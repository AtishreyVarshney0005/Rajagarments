import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const backendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const databasePath = resolve(
  backendDirectory,
  process.env.DATABASE_PATH || "../database/raja-garments.sqlite",
);

mkdirSync(dirname(databasePath), { recursive: true });

export const db = new DatabaseSync(databasePath);

db.exec(readFileSync(resolve(backendDirectory, "..", "database", "schema.sql"), "utf8"));

const sessionColumns = db.prepare("PRAGMA table_info(sessions)").all();
if (!sessionColumns.some((column) => column.name === "customer_id")) {
  db.exec("ALTER TABLE sessions ADD COLUMN customer_id TEXT");
}

export function withTransaction(callback) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = callback();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
