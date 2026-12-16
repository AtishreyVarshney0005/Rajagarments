import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { db, withTransaction } from "./db.js";
import {
  imageContentType,
  imageExtensionFromBuffer,
  videoContentType,
  videoExtensionFromBuffer,
} from "./image-utils.js";
import { saveProductImage } from "./storage.js";

const DEFAULT_CATEGORIES = ["Men", "Women", "Festive Wear", "Kids", "Accessories", "New Born"];
const MAX_PRODUCTS = 2000;
const MAX_CATEGORY_NAME = 80;
const MAX_PRODUCT_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PRODUCT_VIDEO_BYTES = 25 * 1024 * 1024;
const PRODUCT_IMAGE_WIDTHS = [320, 640, 960, 1280, 1600];

async function saveOptimizedProductImage(buffer, extension) {
  const imageId = randomUUID();
  const metadata = await sharp(buffer).metadata();
  if (metadata.pages > 1) {
    const fileName = `${imageId}${extension}`;
    await saveProductImage(fileName, buffer, imageContentType(extension));
    return { image: `/uploads/products/${fileName}` };
  }

  const orientedBuffer = await sharp(buffer).rotate().toBuffer();
  const { width } = await sharp(orientedBuffer).metadata();
  const optimizedBuffer = await sharp(orientedBuffer)
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82, effort: 3 })
    .toBuffer();
  const useWebp = optimizedBuffer.length < buffer.length;
  const outputExtension = useWebp ? ".webp" : extension;
  const outputBuffer = useWebp ? optimizedBuffer : buffer;
  const fileName = `${imageId}${outputExtension}`;

  const responsiveVariants = [];
  if (width) {
    const responsiveWidths = [...new Set([
      ...PRODUCT_IMAGE_WIDTHS,
      Math.min(width, 1600),
    ])].filter((targetWidth) => width >= targetWidth).sort((a, b) => a - b);
    for (const targetWidth of responsiveWidths) {
      const variant = await sharp(orientedBuffer)
        .resize({ width: targetWidth, withoutEnlargement: true })
        .webp({ quality: 78, effort: 3 })
        .toBuffer();
      const variantName = `${imageId}-${targetWidth}.webp`;
      responsiveVariants.push({ targetWidth, variantName, variant });
    }
  }

  await Promise.all([
    saveProductImage(fileName, outputBuffer, imageContentType(outputExtension)),
    ...responsiveVariants.map(({ variantName, variant }) =>
      saveProductImage(variantName, variant, "image/webp")),
  ]);

  return {
    image: `/uploads/products/${fileName}`,
    ...(responsiveVariants.length
      ? {
          imageSrcSet: responsiveVariants
            .map(({ targetWidth, variantName }) => `/uploads/products/${variantName} ${targetWidth}w`)
            .join(", "),
        }
      : {}),
  };
}

export async function uploadAdminProductImage(file) {
  if (!file?.buffer || file.buffer.length > MAX_PRODUCT_IMAGE_BYTES) {
    throw new Error("Choose a product image no larger than 8 MB.");
  }
  const extension = imageExtensionFromBuffer(file.buffer);
  if (!extension) throw new Error("Upload a valid JPEG, PNG, WebP, GIF, or AVIF image.");
  return await saveOptimizedProductImage(file.buffer, extension);
}

export async function uploadAdminProductMedia(file) {
  if (!file?.buffer) throw new Error("Choose a product image or video to upload.");
  const imageExtension = imageExtensionFromBuffer(file.buffer);
  if (imageExtension) {
    if (file.buffer.length > MAX_PRODUCT_IMAGE_BYTES) {
      throw new Error("Product images must be no larger than 8 MB.");
    }
    if (imageExtension === ".gif") {
      const fileName = `${randomUUID()}.gif`;
      await saveProductImage(fileName, file.buffer, imageContentType(imageExtension));
      return { media: `/uploads/products/${fileName}`, type: "animation" };
    }
    const optimizedImage = await saveOptimizedProductImage(file.buffer, imageExtension);
    return { media: optimizedImage.image, imageSrcSet: optimizedImage.imageSrcSet, type: "image" };
  }
  const videoExtension = videoExtensionFromBuffer(file.buffer);
  if (!videoExtension) throw new Error("Upload a JPEG, PNG, WebP, GIF, MP4, or WebM file.");
  if (file.buffer.length > MAX_PRODUCT_VIDEO_BYTES) {
    throw new Error("Product videos must be no larger than 25 MB.");
  }
  const fileName = `${randomUUID()}${videoExtension}`;
  await saveProductImage(fileName, file.buffer, videoContentType(videoExtension));
  return { media: `/uploads/products/${fileName}`, type: "video" };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isValidProductImage(image) {
  return typeof image === "string" &&
    (/^https?:\/\//i.test(image) ||
      /^\/(?:assets|src\/assets)\/[A-Za-z0-9_./-]+\.(?:jpg|jpeg|png|webp|gif|avif)$/i.test(image) ||
      /^\/(?:Men|Women|Kids)%20Cloth\/[1-9]\d*\.webp$/i.test(image) ||
      /^\/New%20Born%20Cloth\/[1-9]\d*\.webp$/i.test(image) ||
      /^\/uploads\/products\/[a-f0-9-]{36}\.(?:jpg|png|webp|gif|avif)$/i.test(image));
}

function isValidProductMedia(media) {
  return typeof media === "string" &&
    (/^https?:\/\//i.test(media) || /^\/uploads\/products\/[a-f0-9-]{36}\.(?:jpg|png|webp|gif|avif|mp4|webm)$/i.test(media));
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
  if (typeof product.image === "string" && product.image && !isValidProductImage(product.image)) {
    throw new Error(`Product "${name}" image must use an http(s) URL or a managed image path.`);
  }
  if (typeof product.image === "string" && product.image.length > 2048) {
    throw new Error(`Product "${name}" image URL is too long.`);
  }
  for (const field of ["isDraft", "hangerAsset", "needsProductDetails"]) {
    if (product[field] !== undefined && typeof product[field] !== "boolean") {
      throw new Error(`Product "${name}" has an invalid ${field} value.`);
    }
  }
  for (const field of ["video"]) {
    if (product[field] !== undefined && product[field] !== null && typeof product[field] !== "string") {
      throw new Error(`Product "${name}" has an invalid ${field}.`);
    }
    if (typeof product[field] === "string" && product[field] &&
        (!isValidProductMedia(product[field]) || product[field].length > 2048)) {
      throw new Error(`Product "${name}" ${field} must use an http(s) URL or a managed media path.`);
    }
  }
  if (product.images !== undefined && product.images !== null) {
    if (!isRecord(product.images)) {
      throw new Error(`Product "${name}" can have up to 7 product images.`);
    }
    const imageValues = Object.values(product.images);
    const primaryImageIsSeparate = typeof product.image === "string" &&
      product.image &&
      !imageValues.includes(product.image);
    if (imageValues.length + Number(primaryImageIsSeparate) > 7) {
      throw new Error(`Product "${name}" can have up to 7 product images.`);
    }
    for (const [view, image] of Object.entries(product.images)) {
      if (!/^[A-Za-z0-9_-]{1,32}$/.test(view) ||
          !isValidProductImage(image) ||
          image.length > 2048) {
        throw new Error(`Product "${name}" has an invalid product image.`);
      }
    }
  }

  const extra = { ...product };
  for (const field of ["id", "name", "category", "type", "price", "mrp", "stock", "image", "description", "gif"]) {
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
    const result = await db.prepare(`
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
    );
    return Number(result.lastInsertRowid);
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
    return normalized.id;
  }
}

export async function saveProduct(product) {
  let productId;
  await withTransaction(async () => {
    const normalized = normalizeProduct(product);
    if (normalized.id === null) {
      const { count } = await db.prepare("SELECT COUNT(*) AS count FROM products").get();
      if (Number(count) >= MAX_PRODUCTS) {
        throw new Error(`The catalogue cannot contain more than ${MAX_PRODUCTS} products.`);
      }
    }
    productId = await insertProduct(product);
  });

  const row = await db.prepare(`
    SELECT products.*, categories.name AS category
    FROM products
    JOIN categories ON categories.id = products.category_id
    WHERE products.id = ?
  `).get(productId);
  if (!row) throw new Error("The saved product could not be loaded.");
  return rowToProduct(row);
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

const DEFAULT_CATALOG_IMPORT_KEY = "default_catalog_bootstrap_v1";
const HANGER_IMPORT_KEY = "legacy_hanger_products_v1";

async function seedHangerProducts(products) {
  if (!Array.isArray(products) || products.length > MAX_PRODUCTS) {
    throw new Error("Initial hanger products are invalid.");
  }
  if (!products.length) return false;

  const seeded = await withTransaction(async () => {
    const claim = await db.prepare(`
      INSERT INTO storefront_settings(key, value)
      VALUES (?, 'complete')
      ON CONFLICT(key) DO NOTHING
    `).run(HANGER_IMPORT_KEY);
    if (claim.changes === 0) return false;

    const { count } = await db.prepare("SELECT COUNT(*) AS count FROM products").get();
    if (Number(count) + products.length > MAX_PRODUCTS) {
      throw new Error(`The catalogue cannot contain more than ${MAX_PRODUCTS} products.`);
    }
    for (const product of products) await insertProduct(product);
    return true;
  });

  if (seeded) await db.syncIdentity("products");
  return seeded;
}

async function setDraftSampleInventory() {
  const products = await getProducts();
  for (const product of products) {
    if (!product.isDraft || !product.hangerAsset || !product.needsProductDetails) continue;

    const needsSamplePrice = product.price === 1 && product.seedPrice === 1;
    const needsSampleStock = product.stock === null || product.stock === undefined;
    if (!needsSamplePrice && !needsSampleStock) continue;

    const price = needsSamplePrice
      ? 500 + ((product.id * 137) % 1501)
      : product.price;
    await saveProduct({
      ...product,
      price,
      mrp: needsSamplePrice ? Math.max(price, product.mrp) : product.mrp,
      stock: needsSampleStock ? 5 + ((product.id * 7) % 8) : product.stock,
      ...(needsSamplePrice ? { seedPrice: price } : {}),
    });
  }
}

export async function seedCatalog({ products = [], categories = [], hangerProducts = [] }) {
  const productCount = (await (db.prepare("SELECT COUNT(*) AS count FROM products").get())).count;

  let seeded = false;
  const defaultCatalogImport = await db.prepare(
    "SELECT value FROM storefront_settings WHERE key = ?",
  ).get(DEFAULT_CATALOG_IMPORT_KEY);
  if (Number(productCount) > 0 && !defaultCatalogImport) {
    await db.prepare(`
      INSERT INTO storefront_settings(key, value)
      VALUES (?, 'complete')
      ON CONFLICT(key) DO NOTHING
    `).run(DEFAULT_CATALOG_IMPORT_KEY);
  } else if (Number(productCount) === 0 && !defaultCatalogImport) {
    if (!Array.isArray(products) || products.length > MAX_PRODUCTS || !Array.isArray(categories) || categories.length > 100) {
      throw new Error("Initial catalog is invalid.");
    }
    const categoryNames = [...new Set([
      ...DEFAULT_CATEGORIES,
      ...categories.map((item) => typeof item === "string" ? item : item?.name),
    ])].filter((name) => typeof name === "string" && name.trim());
    const initialCatalogSeeded = await withTransaction(async () => {
      const claim = await db.prepare(`
        INSERT INTO storefront_settings(key, value)
        VALUES (?, 'complete')
        ON CONFLICT(key) DO NOTHING
      `).run(DEFAULT_CATALOG_IMPORT_KEY);
      if (claim.changes === 0) return false;

      const { count } = await db.prepare("SELECT COUNT(*) AS count FROM products").get();
      if (Number(count) > 0) return false;
      for (const name of categoryNames) await ensureCategory(name);
      for (const product of products) await insertProduct(product);
      return products.length > 0;
    });
    if (initialCatalogSeeded) await db.syncIdentity("products");
    seeded = initialCatalogSeeded;
  }

  seeded = await seedHangerProducts(hangerProducts) || seeded;
  await setDraftSampleInventory();
  return { seeded, products: (await (getProducts())), categories: (await (getCategories())) };
}
