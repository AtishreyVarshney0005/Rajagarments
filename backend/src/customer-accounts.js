import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { db } from "./db.js";

const scryptAsync = promisify(scrypt);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

function publicAccount(account) {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    createdAt: new Date(`${account.created_at.replace(" ", "T")}Z`).toISOString(),
    lastLoginAt: new Date(`${account.last_login_at.replace(" ", "T")}Z`).toISOString(),
  };
}

export async function createCustomerAccount({ name, email, password }) {
  const normalizedName = typeof name === "string" ? name.trim() : "";
  if (!normalizedName || normalizedName.length > 120) {
    throw invalidAccount("Enter your name (up to 120 characters).");
  }
  const normalizedEmail = normalizeEmail(email);
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    throw invalidAccount("Password must be between 8 and 128 characters.");
  }

  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  const passwordHash = `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;

  try {
    const result = db.prepare(`
      INSERT INTO customer_accounts(name, email, password_hash)
      VALUES (?, ?, ?)
    `).run(normalizedName, normalizedEmail, passwordHash);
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
    SELECT id, name, email, created_at, last_login_at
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
    SELECT id, name, email, password_hash, created_at, last_login_at
    FROM customer_accounts WHERE email = ?
  `).get(normalizedEmail);
  if (!account || typeof password !== "string" || password.length > 128) return null;

  const [algorithm, saltHex, hashHex] = account.password_hash.split("$");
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
  if (!timingSafeEqual(actual, expected)) return null;

  db.prepare("UPDATE customer_accounts SET last_login_at = datetime('now') WHERE id = ?").run(account.id);
  return getCustomerAccountById(account.id);
}
