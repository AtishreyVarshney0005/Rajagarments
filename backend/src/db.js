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

function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((entry) => entry.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn("sessions", "customer_id", "TEXT");
ensureColumn("customer_accounts", "phone", "TEXT NOT NULL DEFAULT ''");
ensureColumn("customer_accounts", "date_of_birth", "TEXT NOT NULL DEFAULT ''");
ensureColumn("customer_accounts", "avatar_file_name", "TEXT NOT NULL DEFAULT ''");
ensureColumn("customer_accounts", "updated_at", "TEXT NOT NULL DEFAULT ''");
ensureColumn("orders", "customer_id", "INTEGER REFERENCES customer_accounts(id) ON DELETE SET NULL");
ensureColumn("orders", "discount", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("orders", "coupon_code", "TEXT");
ensureColumn("orders", "shipping_address_json", "TEXT NOT NULL DEFAULT '{}'");
ensureColumn("orders", "gateway_order_id", "TEXT");
ensureColumn("orders", "gateway_payment_id", "TEXT");
ensureColumn("order_items", "size", "TEXT NOT NULL DEFAULT ''");
ensureColumn("order_items", "color", "TEXT NOT NULL DEFAULT ''");
db.exec("CREATE INDEX IF NOT EXISTS orders_customer_idx ON orders(customer_id, created_at DESC)");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS orders_gateway_order_idx ON orders(gateway_order_id)");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS orders_gateway_payment_idx ON orders(gateway_payment_id)");
db.exec("UPDATE customer_accounts SET updated_at = datetime('now') WHERE updated_at = ''");
db.exec(`
  UPDATE orders
  SET customer_id = (
    SELECT customer_accounts.id
    FROM customer_accounts
    WHERE lower(customer_accounts.email) = lower(orders.customer_email)
  )
  WHERE customer_id IS NULL AND customer_email <> '';
`);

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
