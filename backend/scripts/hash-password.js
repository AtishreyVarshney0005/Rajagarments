import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

async function readPassword() {
  if (!process.stdin.isTTY) {
    throw new Error("Run this command in an interactive terminal so the password is not echoed.");
  }
  process.stdout.write("Create a strong owner password (12+ characters): ");
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");

  let password = "";
  return new Promise((resolve, reject) => {
    const onData = (character) => {
      if (character === "\u0003") {
        process.stdin.off("data", onData);
        process.stdin.setRawMode(false);
        process.stdout.write("\n");
        reject(new Error("Password creation cancelled."));
      } else if (character === "\r" || character === "\n") {
        process.stdin.off("data", onData);
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdout.write("\n");
        resolve(password);
      } else if (character === "\u007f" || character === "\b") {
        password = password.slice(0, -1);
      } else {
        password += character;
      }
    };
    process.stdin.on("data", onData);
  });
}

const password = await readPassword();
if (password.length < 12 || password.length > 1024) {
  throw new Error("Password must contain between 12 and 1024 characters.");
}
const salt = randomBytes(16);
const derived = await scryptAsync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
console.log(`ADMIN_PASSWORD_HASH=scrypt$${salt.toString("hex")}$${derived.toString("hex")}`);
