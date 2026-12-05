import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { db, withTransaction } from "./db.js";

const scryptAsync = promisify(scrypt);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_AVATAR_BYTES = 3 * 1024 * 1024;
const backendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function invalidAccount(message) {
  const error = new Error(message);
  error.code = "INVALID_ACCOUNT";
  return error;
}

function normalizeEmail(email) {
  if (typeof email !== "string") throw invalidAccount("Enter a valid email address.");
  const normalized = email.trim().toLowerCase();
  if (normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
    throw invalidAccount("Enter a valid email address.");
  }
  return normalized;
}

function normalizeDateOfBirth(value) {
  const date = typeof value === "string" ? value.trim() : "";
  if (!date) return "";
  const parsed = new Date(`${date}T00:00:00.000Z`);
  const latestLocalDate = new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date || date < "1900-01-01" || date > latestLocalDate) {
    throw invalidAccount("Enter a valid date of birth.");
  }
  return date;
}

function publicAccount(account) {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    phone: account.phone || "",
    dateOfBirth: account.date_of_birth || "",
    avatarUrl: account.avatar_file_name ? "/api/customer/avatar" : "",
    createdAt: new Date(`${account.created_at.replace(" ", "T")}Z`).toISOString(),
    lastLoginAt: new Date(`${account.last_login_at.replace(" ", "T")}Z`).toISOString(),
  };
}

function avatarExtension(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return ".jpg";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return ".png";
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP") return ".webp";
  return "";
}

function customerAvatarDirectory() {
  return resolve(backendDirectory, process.env.CUSTOMER_AVATARS_PATH || "./private/customer-avatars");
}

async function removeManagedAvatar(fileName) {
  if (!/^([a-f0-9-]{36})\.(jpg|png|webp)$/i.test(fileName || "")) return;
  await unlink(join(customerAvatarDirectory(), fileName)).catch((error) => {
    if (error.code !== "ENOENT") {
      console.error("Could not remove a retired customer profile photo.", error);
    }
  });
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

async function verifyPassword(password, passwordHash) {
  const [algorithm, saltHex, hashHex] = passwordHash.split("$");
  if (algorithm !== "scrypt" || !/^(?:[a-f0-9]{2}){16}$/i.test(saltHex) ||
      !/^(?:[a-f0-9]{2}){64}$/i.test(hashHex)) {
    throw new Error("Stored customer password hash is invalid.");
  }
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scryptAsync(password, Buffer.from(saltHex, "hex"), expected.length, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return timingSafeEqual(actual, expected);
}

export async function createCustomerAccount({ name, email, password, phone = "" }) {
  const normalizedName = typeof name === "string" ? name.trim() : "";
  if (!normalizedName || normalizedName.length > 120) {
    throw invalidAccount("Enter your name (up to 120 characters).");
  }
  const normalizedEmail = normalizeEmail(email);
  const normalizedPhone = typeof phone === "string" ? phone.trim() : "";
  if (normalizedPhone.length > 40 || (normalizedPhone && !/^[+()\d\s-]{7,40}$/.test(normalizedPhone))) {
    throw invalidAccount("Enter a valid phone number.");
  }
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    throw invalidAccount("Password must be between 8 and 128 characters.");
  }
  const passwordHash = await hashPassword(password);

  try {
    const result = db.prepare(`
      INSERT INTO customer_accounts(name, email, phone, password_hash)
      VALUES (?, ?, ?, ?)
    `).run(normalizedName, normalizedEmail, normalizedPhone, passwordHash);
    db.prepare(`
      UPDATE orders SET customer_id = ?, updated_at = datetime('now')
      WHERE customer_id IS NULL AND lower(customer_email) = lower(?)
    `).run(Number(result.lastInsertRowid), normalizedEmail);
    return getCustomerAccountById(Number(result.lastInsertRowid));
  } catch (error) {
    if (error.message?.includes("UNIQUE constraint failed: customer_accounts.email")) {
      const duplicateError = new Error("An account with this email already exists. Please sign in.");
      duplicateError.code = "EMAIL_IN_USE";
      throw duplicateError;
    }
    throw error;
  }
}

export function getCustomerAccountById(id) {
  const account = db.prepare(`
    SELECT id, name, email, phone, date_of_birth, avatar_file_name, created_at, last_login_at
    FROM customer_accounts WHERE id = ?
  `).get(id);
  return account ? publicAccount(account) : null;
}

export async function authenticateCustomerAccount(email, password) {
  let normalizedEmail;
  try {
    normalizedEmail = normalizeEmail(email);
  } catch (error) {
    return null;
  }
  const account = db.prepare(`
    SELECT id, name, email, phone, password_hash, created_at, last_login_at
    FROM customer_accounts WHERE email = ?
  `).get(normalizedEmail);
  if (!account || typeof password !== "string" || password.length > 128) return null;

  if (!await verifyPassword(password, account.password_hash)) return null;

  db.prepare("UPDATE customer_accounts SET last_login_at = datetime('now') WHERE id = ?").run(account.id);
  return getCustomerAccountById(account.id);
}

export async function updateCustomerProfile(customerId, { name, email, phone, dateOfBirth, currentPassword }) {
  const normalizedName = typeof name === "string" ? name.trim() : "";
  const normalizedPhone = typeof phone === "string" ? phone.trim() : "";
  const current = db.prepare("SELECT email, date_of_birth, password_hash FROM customer_accounts WHERE id = ?")
    .get(customerId);
  if (!current) throw invalidAccount("Customer account not found.");
  const normalizedEmail = normalizeEmail(email ?? current.email);
  const normalizedDateOfBirth = normalizeDateOfBirth(dateOfBirth ?? current.date_of_birth);
  if (!normalizedName || normalizedName.length > 120) {
    throw invalidAccount("Enter your name (up to 120 characters).");
  }
  if (normalizedPhone.length > 40 || (normalizedPhone && !/^[+()\d\s-]{7,40}$/.test(normalizedPhone))) {
    throw invalidAccount("Enter a valid phone number.");
  }
  if (normalizedEmail !== current.email.toLowerCase() &&
      (typeof currentPassword !== "string" || !await verifyPassword(currentPassword, current.password_hash))) {
    throw invalidAccount("Confirm your current password before changing your email address.");
  }
  try {
    withTransaction(() => {
      db.prepare(`
        UPDATE customer_accounts
        SET name = ?, email = ?, phone = ?, date_of_birth = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(normalizedName, normalizedEmail, normalizedPhone, normalizedDateOfBirth, customerId);
      db.prepare(`
        UPDATE orders
        SET customer_name = ?, customer_email = ?, customer_phone = ?, updated_at = datetime('now')
        WHERE customer_id = ?
      `).run(normalizedName, normalizedEmail, normalizedPhone, customerId);
    });
  } catch (error) {
    if (error.message?.includes("UNIQUE constraint failed: customer_accounts.email")) {
      const duplicateError = new Error("An account with this email already exists.");
      duplicateError.code = "EMAIL_IN_USE";
      throw duplicateError;
    }
    throw error;
  }
  return getCustomerAccountById(customerId);
}

export async function updateCustomerAvatar(customerId, file) {
  if (!file?.buffer || file.buffer.length > MAX_AVATAR_BYTES) {
    throw invalidAccount("Choose an image no larger than 3 MB.");
  }
  const extension = avatarExtension(file.buffer);
  if (!extension) throw invalidAccount("Upload a valid JPEG, PNG, or WebP image.");
  const account = db.prepare("SELECT avatar_file_name FROM customer_accounts WHERE id = ?").get(customerId);
  if (!account) throw invalidAccount("Customer account not found.");

  const fileName = `${randomUUID()}${extension}`;
  const directory = customerAvatarDirectory();
  const destination = join(directory, fileName);
  await mkdir(directory, { recursive: true });
  await writeFile(destination, file.buffer, { flag: "wx" });
  try {
    db.prepare("UPDATE customer_accounts SET avatar_file_name = ?, updated_at = datetime('now') WHERE id = ?")
      .run(fileName, customerId);
  } catch (error) {
    await unlink(destination).catch((cleanupError) => {
      console.error("Could not clean up an unused customer profile photo.", cleanupError);
    });
    throw error;
  }
  await removeManagedAvatar(account.avatar_file_name);
  return getCustomerAccountById(customerId);
}

export async function deleteCustomerAvatar(customerId) {
  const account = db.prepare("SELECT avatar_file_name FROM customer_accounts WHERE id = ?").get(customerId);
  if (!account) throw invalidAccount("Customer account not found.");
  db.prepare("UPDATE customer_accounts SET avatar_file_name = '', updated_at = datetime('now') WHERE id = ?")
    .run(customerId);
  await removeManagedAvatar(account.avatar_file_name);
  return getCustomerAccountById(customerId);
}

export async function readCustomerAvatar(customerId) {
  const account = db.prepare("SELECT avatar_file_name FROM customer_accounts WHERE id = ?").get(customerId);
  if (!account?.avatar_file_name || !/^([a-f0-9-]{36})\.(jpg|png|webp)$/i.test(account.avatar_file_name)) {
    const error = new Error("Profile photo not found.");
    error.code = "NOT_FOUND";
    throw error;
  }
  try {
    const buffer = await readFile(join(customerAvatarDirectory(), account.avatar_file_name));
    const extension = extname(account.avatar_file_name).toLowerCase();
    return {
      buffer,
      contentType: extension === ".jpg" ? "image/jpeg" : extension === ".png" ? "image/png" : "image/webp",
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      const missing = new Error("Profile photo not found.");
      missing.code = "NOT_FOUND";
      throw missing;
    }
    throw error;
  }
}

export async function changeCustomerPassword(customerId, currentPassword, newPassword) {
  if (typeof currentPassword !== "string" || typeof newPassword !== "string" ||
      newPassword.length < 8 || newPassword.length > 128) {
    throw invalidAccount("New password must be between 8 and 128 characters.");
  }
  const account = db.prepare("SELECT password_hash FROM customer_accounts WHERE id = ?").get(customerId);
  if (!account || !await verifyPassword(currentPassword, account.password_hash)) {
    const error = new Error("Current password is incorrect.");
    error.code = "INVALID_CURRENT_PASSWORD";
    throw error;
  }
  db.prepare(`
    UPDATE customer_accounts
    SET password_hash = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(await hashPassword(newPassword), customerId);
}
