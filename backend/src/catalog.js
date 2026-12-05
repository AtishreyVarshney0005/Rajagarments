import { db, withTransaction } from "./db.js";

const DEFAULT_CATEGORIES = ["Men", "Women", "Festive Wear", "Kids", "Accessories", "New Born"];
const MAX_PRODUCTS = 2000;
const MAX_CATEGORY_NAME = 80;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeCategoryName(value) {
  if (typeof value !== "string") throw new Error("Category name is required.");
  const name = value.trim();
  if (!name || name.length > MAX_CATEGORY_NAME) {
    throw new Error(`Category names must be between 1 and ${MAX_CATEGORY_NAME} characters.`);
  }
  return name;
}

async function ensureCategory(name, color = null) {
  const categoryName = normalizeCategoryName(name);
  (await (db.prepare("INSERT INTO categories(name, color) VALUES (?, ?) ON CONFLICT DO NOTHING")
    .run(categoryName, typeof color === "string" ? color.slice(0, 20) : null)));
  return (await (db.prepare("SELECT id FROM categories WHERE lower(name) = lower(?)").get(categoryName))).id;
}

function normalizeProduct(product) {
  if (!isRecord(product)) throw new Error("Each product must be an object.");
  const name = typeof product.name === "string" ? product.name.trim() : "";
  const category = normalizeCategoryName(product.category);
  const price = Number(product.price);
  const mrp = Number(product.mrp ?? product.price);
  const stock = product.stock === null || product.stock === undefined
    ? null
    : Number(product.stock);

  if (!name || name.length > 160) throw new Error("Product names must be between 1 and 160 characters.");
  if (!Number.isSafeInteger(price) || price <= 0) throw new Error(`Product "${name}" has an invalid price.`);
  if (!Number.isSafeInteger(mrp) || mrp < price) throw new Error(`Product "${name}" has an invalid original price.`);
  if (stock !== null && (!Number.isSafeInteger(stock) || stock < 0)) {
    throw new Error(`Product "${name}" has an invalid stock level.`);
  }
  if (product.id !== undefined && (!Number.isSafeInteger(Number(product.id)) || Number(product.id) < 1)) {
    throw new Error(`Product "${name}" has an invalid ID.`);
  }
  if (product.image !== undefined && product.image !== null && typeof product.image !== "string") {
    throw new Error(`Product "${name}" has an invalid image URL.`);
  }
  if (typeof product.image === "string" && product.image &&
      !/^https?:\/\//i.test(product.image) &&
      !/^\/(?:assets|src\/assets|uploads\/)[A-Za-z0-9_./-]+$/.test(product.image)) {
    throw new Error(`Product "${name}" image must use an http(s) URL or a managed image path.`);
  }
  if (typeof product.image === "string" && product.image.length > 2048) {
    throw new Error(`Product "${name}" image URL is too long.`);
  }

  const extra = { ...product };
  for (const field of ["id", "name", "category", "type", "price", "mrp", "stock", "image", "description"]) {
    delete extra[field];
  }

  return {
    id: product.id === undefined ? null : Number(product.id),
    name,
    category,
    type: typeof product.type === "string" ? product.type.slice(0, 80) : category,
    price,
    mrp,
    stock,
    image: typeof product.image === "string" ? product.image.slice(0, 2048) : null,
    description: typeof product.description === "string" ? product.description.slice(0, 10000) : "",
    extraJson: JSON.stringify(extra),
  };
}

function rowToProduct(row) {
  let extra = {};
  try {
    extra = JSON.parse(row.extra_json);
  } catch (error) {
    console.error("Could not parse saved product metadata.", error);
  }
  return {
    ...extra,
    id: row.id,
    name: row.name,
    type: row.type,
    category: row.category,
    price: row.price,
    mrp: row.mrp,
    stock: row.stock,
    image: row.image,
    description: row.description,
  };
}

export async function getCategories() {
  return (await (db.prepare("SELECT id, name, color FROM categories ORDER BY name COLLATE NOCASE").all()));
}

export async function getProducts() {
  const rows = (await (db.prepare(`
    SELECT products.*, categories.name AS category
    FROM products
    JOIN categories ON categories.id = products.category_id
    ORDER BY products.id
  `).all()));
  return rows.map(rowToProduct);
}

async function insertProduct(product) {
  const normalized = normalizeProduct(product);
  const categoryId = (await (ensureCategory(normalized.category)));
  if (normalized.id === null) {
    (await (db.prepare(`
      INSERT INTO products(name, category_id, type, price, mrp, stock, image, description, extra_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      normalized.name,
      categoryId,
      normalized.type,
      normalized.price,
      normalized.mrp,
      normalized.stock,
      normalized.image,
      normalized.description,
      normalized.extraJson,
    )));
  } else {
    (await (db.prepare(`
      INSERT INTO products(id, name, category_id, type, price, mrp, stock, image, description, extra_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        category_id = excluded.category_id,
        type = excluded.type,
        price = excluded.price,
        mrp = excluded.mrp,
        stock = excluded.stock,
        image = excluded.image,
        description = excluded.description,
        extra_json = excluded.extra_json,
        updated_at = datetime('now')
    `).run(
      normalized.id,
      normalized.name,
      categoryId,
      normalized.type,
      normalized.price,
      normalized.mrp,
      normalized.stock,
      normalized.image,
      normalized.description,
      normalized.extraJson,
    )));
  }
}

export async function replaceProducts(products) {
  if (!Array.isArray(products) || products.length > MAX_PRODUCTS) {
    throw new Error(`Products must be a list with no more than ${MAX_PRODUCTS} entries.`);
  }
  const seenIds = new Set();
  products.forEach((product) => {
    const normalized = normalizeProduct(product);
    if (normalized.id === null) throw new Error("Every product must have an ID.");
    if (seenIds.has(normalized.id)) throw new Error("Product IDs must be unique.");
    seenIds.add(normalized.id);
  });

  (await (withTransaction(async () => {
    for (const product of products) await insertProduct(product);
    if (seenIds.size) {
      const placeholders = [...seenIds].map(() => "?").join(",");
      (await (db.prepare(`DELETE FROM products WHERE id NOT IN (${placeholders})`).run(...seenIds)));
    } else {
      (await (db.prepare("DELETE FROM products").run()));
    }
  })));
  await db.syncIdentity("products");
  return (await (getProducts()));
}

export async function replaceCategories(categories) {
  if (!Array.isArray(categories) || categories.length > 100) {
    throw new Error("Categories must be a list with no more than 100 entries.");
  }
  const names = categories.map((item) => normalizeCategoryName(typeof item === "string" ? item : item?.name));
  if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) {
    throw new Error("Category names must be unique.");
  }
  const used = (await (db.prepare(`
    SELECT DISTINCT categories.name
    FROM products JOIN categories ON categories.id = products.category_id
  `).all())).map((row) => row.name);
  const missingUsed = used.filter((name) => !names.some((candidate) => candidate.toLowerCase() === name.toLowerCase()));
  if (missingUsed.length) {
    throw new Error(`Move products out of ${missingUsed.join(", ")} before deleting those categories.`);
  }

  (await (withTransaction(async () => {
    for (const name of names) await ensureCategory(name);
    const keptIds = [];
    for (const name of names) {
      keptIds.push((await (db.prepare("SELECT id FROM categories WHERE lower(name) = lower(?)").get(name))).id);
    }
    if (keptIds.length) {
      (await (db.prepare(`DELETE FROM categories WHERE id NOT IN (${keptIds.map(() => "?").join(",")})`).run(...keptIds)));
    } else {
      (await (db.prepare("DELETE FROM categories").run()));
    }
  })));
  return (await (getCategories()));
}

export async function seedCatalog({ products = [], categories = [] }) {
  const productCount = (await (db.prepare("SELECT COUNT(*) AS count FROM products").get())).count;
  if (productCount > 0) return { seeded: false, products: (await (getProducts())), categories: (await (getCategories())) };

  if (!Array.isArray(products) || products.length > MAX_PRODUCTS || !Array.isArray(categories) || categories.length > 100) {
    throw new Error("Initial catalog is invalid.");
  }
  const categoryNames = [...new Set([...DEFAULT_CATEGORIES, ...categories.map((item) => typeof item === "string" ? item : item?.name)])]
    .filter((name) => typeof name === "string" && name.trim());
  (await (withTransaction(async () => {
    for (const name of categoryNames) await ensureCategory(name);
    for (const product of products) await insertProduct(product);
  })));
  await db.syncIdentity("products");
  return { seeded: products.length > 0, products: (await (getProducts())), categories: (await (getCategories())) };
}

export { DEFAULT_CATEGORIES };
