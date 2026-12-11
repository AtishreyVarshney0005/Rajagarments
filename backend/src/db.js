import { AsyncLocalStorage } from "node:async_hooks";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import pg from "pg";
const {
  Pool,
  types
} = pg;
const backendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const transactionContext = new AsyncLocalStorage();
const isPostgres = Boolean(process.env.DATABASE_URL);
let sqlite;
let pool;
types.setTypeParser(20, value => Number(value));
types.setTypeParser(1114, value => value);
types.setTypeParser(1184, value => value.replace(/([+-]\d\d):?(\d\d)$/, ""));
types.setTypeParser(1700, value => Number(value));
function sqliteDatabasePath() {
  const path = resolve(backendDirectory, process.env.DATABASE_PATH || "../database/raja-garments.sqlite");
  mkdirSync(dirname(path), {
    recursive: true
  });
  return path;
}
function replaceSqliteSyntax(sql) {
  let parameterIndex = 0;
  let result = "";
  let singleQuoted = false;
  let doubleQuoted = false;
  for (let index = 0; index < sql.length; index += 1) {
    const character = sql[index];
    if (character === "'" && !doubleQuoted) {
      result += character;
      if (singleQuoted && sql[index + 1] === "'") {
        result += sql[index + 1];
        index += 1;
      } else {
        singleQuoted = !singleQuoted;
      }
      continue;
    }
    if (character === '"' && !singleQuoted) {
      doubleQuoted = !doubleQuoted;
      result += character;
      continue;
    }
    if (character === "?" && !singleQuoted && !doubleQuoted) {
      parameterIndex += 1;
      result += `$${parameterIndex}`;
      continue;
    }
    result += character;
  }
  return result.replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/gi, "INSERT INTO").replace(/\s+COLLATE\s+NOCASE\b/gi, "").replace(/\bdatetime\(\s*'now'\s*\)/gi, "CURRENT_TIMESTAMP").replace(/\bdate\(\s*'now'\s*\)/gi, "CURRENT_DATE").replace(/\bAS\s+([a-z_][a-z0-9_]*)\b/gi, (match, alias) => /[A-Z]/.test(alias) ? `AS "${alias}"` : match);
}
function withReturningId(sql) {
  if (!/^\s*INSERT\s+INTO\b/i.test(sql) || /\bRETURNING\b/i.test(sql)) return sql;
  const table = sql.match(/^\s*INSERT\s+INTO\s+([a-z_][a-z0-9_]*)/i)?.[1]?.toLowerCase();
  const idTables = new Set(["customer_accounts", "categories", "products", "orders", "order_items", "customer_addresses", "customer_notifications", "customer_requests", "customer_support_tickets", "customer_reviews", "coupons"]);
  if (!idTables.has(table)) return sql;
  return `${sql.trimEnd()} RETURNING id`;
}
async function initializePostgres() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for the production PostgreSQL database.");
  }
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000
  });
  pool.on("error", error => {
    console.error("PostgreSQL connection error.", error);
  });
  const schema = readFileSync(resolve(backendDirectory, "src", "schema.postgres.sql"), "utf8");
  await pool.query(schema);
}
if (isPostgres) {
  await initializePostgres();
} else {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Set DATABASE_URL to a persistent PostgreSQL database in production.");
  }
  sqlite = new DatabaseSync(sqliteDatabasePath());
  sqlite.exec(readFileSync(resolve(backendDirectory, "..", "database", "schema.sql"), "utf8"));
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
  ensureColumn("orders", "expected_delivery_date", "TEXT");
  ensureColumn("order_items", "size", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("order_items", "color", "TEXT NOT NULL DEFAULT ''");
  sqlite.exec("CREATE INDEX IF NOT EXISTS orders_customer_idx ON orders(customer_id, created_at DESC)");
  sqlite.exec("CREATE UNIQUE INDEX IF NOT EXISTS orders_gateway_order_idx ON orders(gateway_order_id)");
  sqlite.exec("CREATE UNIQUE INDEX IF NOT EXISTS orders_gateway_payment_idx ON orders(gateway_payment_id)");
  sqlite.exec("UPDATE customer_accounts SET updated_at = datetime('now') WHERE updated_at = ''");
  sqlite.exec(`
    UPDATE orders
    SET customer_id = (
      SELECT customer_accounts.id
      FROM customer_accounts
      WHERE lower(customer_accounts.email) = lower(orders.customer_email)
    )
    WHERE customer_id IS NULL AND customer_email <> '';
  `);
}
function ensureColumn(table, column, definition) {
  const columns = sqlite.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some(entry => entry.name === column)) {
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
function queryClient() {
  return transactionContext.getStore() || pool;
}
function querySql(sql) {
  const converted = replaceSqliteSyntax(sql);
  return withReturningId(converted);
}
export const db = {
  isPostgres,
  prepare(sql) {
    if (isPostgres) {
      const statement = querySql(sql);
      return {
        all: async (...parameters) => (await queryClient().query(statement, parameters)).rows,
        get: async (...parameters) => (await queryClient().query(statement, parameters)).rows[0],
        run: async (...parameters) => {
          const result = await queryClient().query(statement, parameters);
          return {
            changes: result.rowCount,
            lastInsertRowid: result.rows[0]?.id
          };
        }
      };
    }
    return {
      all: async (...parameters) => sqlite.prepare(sql).all(...parameters),
      get: async (...parameters) => sqlite.prepare(sql).get(...parameters),
      run: async (...parameters) => sqlite.prepare(sql).run(...parameters)
    };
  },
  async close() {
    if (isPostgres) await pool.end();else sqlite.close();
  },
  async syncIdentity(table) {
    if (!isPostgres) return;
    const identityTables = new Set(["orders", "products"]);
    if (!identityTables.has(table)) throw new Error("Cannot synchronize an unknown database identity.");
    await pool.query(`
      SELECT setval(
        pg_get_serial_sequence('${table}', 'id'),
        GREATEST(COALESCE(MAX(id), 1), 1),
        MAX(id) IS NOT NULL
      ) FROM ${table}
    `);
  }
};
export async function withTransaction(callback) {
  if (isPostgres) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await transactionContext.run(client, callback);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  sqlite.exec("BEGIN IMMEDIATE");
  try {
    const result = await callback();
    sqlite.exec("COMMIT");
    return result;
  } catch (error) {
    sqlite.exec("ROLLBACK");
    throw error;
  }
}
