import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { db } from "./db.js";
import {
  authenticateCustomerAccount,
  createCustomerAccount,
  getCustomerAccountById,
} from "./customer-accounts.js";

const scryptAsync = promisify(scrypt);
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const COOKIE_NAME = "raja_admin_session";
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const loginAttempts = new Map();
const customerLoginAttempts = new Map();

function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function readCookie(request, name) {
  const cookies = request.headers.cookie || "";
  const entry = cookies.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : "";
}

function sessionCookie(token, secure) {
  const secureAttribute = secure ? "; Secure" : "";
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_MS / 1000}${secureAttribute}`;
}

function clearSessionCookie(secure) {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? "; Secure" : ""}`;
}

function isTrustedOrigin(origin) {
  const expectedOrigin = process.env.APP_ORIGIN || "http://127.0.0.1:5173";
  if (origin === expectedOrigin) return true;
  if (process.env.NODE_ENV === "production") return false;

  const loopbackHosts = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
  try {
    const expected = new URL(expectedOrigin);
    const actual = new URL(origin);
    return actual.origin === origin &&
      actual.protocol === expected.protocol &&
      actual.port === expected.port &&
      loopbackHosts.has(expected.hostname) &&
      loopbackHosts.has(actual.hostname);
  } catch (error) {
    return false;
  }
}

async function createSession(ownerId = null, customerId = null) {
  (await (db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now())));
  const token = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  (await (db.prepare(`
    INSERT INTO sessions(session_hash, csrf_token, owner_id, customer_id, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(hashSessionToken(token), csrfToken, ownerId, customerId, expiresAt)));
  return { token, csrfToken, ownerId, expiresAt };
}

async function findSession(token) {
  if (!token || token.length > 200) return null;
  const session = (await (db.prepare(`
    SELECT session_hash, csrf_token, owner_id, customer_id, expires_at
    FROM sessions
    WHERE session_hash = ?
  `).get(hashSessionToken(token))));
  if (!session) return null;
  if (session.expires_at <= Date.now()) {
    (await (db.prepare("DELETE FROM sessions WHERE session_hash = ?").run(session.session_hash)));
    return null;
  }
  return session;
}

function passwordParts(encoded) {
  const parts = encoded.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt" ||
      !/^(?:[a-f0-9]{2}){16,64}$/i.test(parts[1]) ||
      !/^(?:[a-f0-9]{2}){32,128}$/i.test(parts[2])) {
    throw new Error("ADMIN_PASSWORD_HASH must use the format produced by npm run hash-password.");
  }
  return { salt: Buffer.from(parts[1], "hex"), expected: Buffer.from(parts[2], "hex") };
}

export function validateOwnerPasswordHash(encodedHash) {
  passwordParts(encodedHash);
}

export async function verifyOwnerPassword(password, encodedHash) {
  const { salt, expected } = passwordParts(encodedHash);
  const actual = await scryptAsync(password, salt, expected.length, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return timingSafeEqual(actual, expected);
}

export async function attachSession(request, response, next) {
  try {
    request.session = (await (findSession(readCookie(request, COOKIE_NAME))));
    next();
  } catch (error) {
    next(error);
  }
}

export async function issueCsrfToken(request, response, secure, next) {
  try {
    const session = request.session || (await (createSession()));
    const csrfToken = session.csrf_token || session.csrfToken;
    if (!csrfToken) throw new Error("Could not issue a CSRF token for the current session.");
    response.setHeader("Set-Cookie", sessionCookie(
      request.session ? readCookie(request, COOKIE_NAME) : session.token,
      secure,
    ));
    response.json({ csrfToken });
  } catch (error) {
    next(error);
  }
}

export function requireTrustedMutation(request, response, next) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return next();

  if (!isTrustedOrigin(request.get("origin"))) {
    return response.status(403).json({ error: "Request origin is not allowed." });
  }
  if (!request.session || request.get("x-csrf-token") !== request.session.csrf_token) {
    return response.status(403).json({ error: "Session expired. Refresh the page and try again." });
  }
  return next();
}

export function requireOwner(request, response, next) {
  const configuredOwnerId = process.env.ADMIN_USER_ID;
  if (!request.session?.owner_id || request.session.owner_id !== configuredOwnerId) {
    return response.status(401).json({ error: "Owner sign-in required." });
  }
  return next();
}

export function requireCustomer(request, response, next) {
  if (!request.session?.customer_id) {
    return response.status(401).json({ error: "Customer sign-in required." });
  }
  return next();
}

export function getCurrentOwner(request, response) {
  if (!request.session?.owner_id || request.session.owner_id !== process.env.ADMIN_USER_ID) {
    return response.json({ authenticated: false });
  }
  return response.json({ authenticated: true, userId: request.session.owner_id });
}

export async function getCurrentCustomer(request, response) {
  const customer = request.session?.customer_id
    ? (await (getCustomerAccountById(request.session.customer_id)))
    : null;
  return response.json({ authenticated: Boolean(customer), customer });
}

export async function signupCustomer(request, response, secure, next) {
  try {
    const customer = await (await (createCustomerAccount(request.body || {})));
    if (request.session) {
      (await (db.prepare("DELETE FROM sessions WHERE session_hash = ?").run(request.session.session_hash)));
    }
    const session = (await (createSession(null, customer.id)));
    response.setHeader("Set-Cookie", sessionCookie(session.token, secure));
    return response.status(201).json({ authenticated: true, customer, csrfToken: session.csrfToken });
  } catch (error) {
    if (error.code === "EMAIL_IN_USE") {
      return response.status(409).json({ error: error.message });
    }
    if (error.code === "INVALID_ACCOUNT") {
      return response.status(400).json({ error: error.message });
    }
    return next(error);
  }
}

export async function loginCustomer(request, response, secure) {
  const now = Date.now();
  const address = request.ip || "unknown";
  const attempt = customerLoginAttempts.get(address);
  if (attempt && now - attempt.startedAt < LOGIN_WINDOW_MS && attempt.count >= LOGIN_MAX_ATTEMPTS) {
    return response.status(429).json({ error: "Too many sign-in attempts. Try again in 15 minutes." });
  }
  if (!attempt || now - attempt.startedAt >= LOGIN_WINDOW_MS) {
    customerLoginAttempts.set(address, { startedAt: now, count: 0 });
  }

  const customer = await (await (authenticateCustomerAccount(request.body?.email, request.body?.password)));
  if (!customer) {
    const current = customerLoginAttempts.get(address);
    customerLoginAttempts.set(address, { ...current, count: (current?.count || 0) + 1 });
    return response.status(401).json({ error: "Email or password is incorrect." });
  }

  customerLoginAttempts.delete(address);
  if (request.session) {
    (await (db.prepare("DELETE FROM sessions WHERE session_hash = ?").run(request.session.session_hash)));
  }
  const session = (await (createSession(null, customer.id)));
  response.setHeader("Set-Cookie", sessionCookie(session.token, secure));
  return response.json({ authenticated: true, customer, csrfToken: session.csrfToken });
}

export async function logoutCustomer(request, response, secure) {
  if (request.session) {
    (await (db.prepare("DELETE FROM sessions WHERE session_hash = ?").run(request.session.session_hash)));
  }
  response.setHeader("Set-Cookie", clearSessionCookie(secure));
  return response.json({ authenticated: false });
}

export async function loginOwner(request, response, secure) {
  const now = Date.now();
  const address = request.ip || "unknown";
  const attempt = loginAttempts.get(address);
  if (attempt && now - attempt.startedAt < LOGIN_WINDOW_MS && attempt.count >= LOGIN_MAX_ATTEMPTS) {
    return response.status(429).json({ error: "Too many sign-in attempts. Try again in 15 minutes." });
  }
  if (!attempt || now - attempt.startedAt >= LOGIN_WINDOW_MS) {
    loginAttempts.set(address, { startedAt: now, count: 0 });
  }

  const userId = typeof request.body?.userId === "string" ? request.body.userId.trim() : "";
  const password = typeof request.body?.password === "string" ? request.body.password : "";
  if (!userId || userId.length > 128 || password.length > 1024) {
    const current = loginAttempts.get(address);
    loginAttempts.set(address, { ...current, count: (current?.count || 0) + 1 });
    return response.status(401).json({ error: "User ID or password is incorrect." });
  }
  let validPassword = false;
  try {
    validPassword = await (await (verifyOwnerPassword(password, process.env.ADMIN_PASSWORD_HASH || "")));
  } catch (error) {
    return response.status(500).json({ error: "Owner credentials are not configured correctly." });
  }

  if (userId !== process.env.ADMIN_USER_ID || !validPassword) {
    const current = loginAttempts.get(address);
    loginAttempts.set(address, { ...current, count: (current?.count || 0) + 1 });
    return response.status(401).json({ error: "User ID or password is incorrect." });
  }

  loginAttempts.delete(address);
  if (request.session) {
    (await (db.prepare("DELETE FROM sessions WHERE session_hash = ?").run(request.session.session_hash)));
  }
  const session = (await (createSession(userId)));
  response.setHeader("Set-Cookie", sessionCookie(session.token, secure));
  return response.json({ authenticated: true, userId, csrfToken: session.csrfToken });
}

export async function logoutOwner(request, response, secure) {
  if (request.session) {
    (await (db.prepare("DELETE FROM sessions WHERE session_hash = ?").run(request.session.session_hash)));
  }
  response.setHeader("Set-Cookie", clearSessionCookie(secure));
  response.json({ authenticated: false });
}

export function createLoginRateLimitCleanup() {
  const timer = setInterval(() => {
    const cutoff = Date.now() - LOGIN_WINDOW_MS;
    for (const [address, attempt] of loginAttempts) {
      if (attempt.startedAt < cutoff) loginAttempts.delete(address);
    }
    for (const [address, attempt] of customerLoginAttempts) {
      if (attempt.startedAt < cutoff) customerLoginAttempts.delete(address);
    }
  }, LOGIN_WINDOW_MS);
  timer.unref();
}
