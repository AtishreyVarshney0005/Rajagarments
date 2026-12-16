import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, after } from "node:test";
import { promisify } from "node:util";
import { randomBytes, scrypt } from "node:crypto";
import sharp from "sharp";

const temporaryDirectory = mkdtempSync(join(tmpdir(), "raja-garments-test-"));
process.env.DATABASE_PATH = join(temporaryDirectory, "test.sqlite");
process.env.UPLOADS_PATH = join(temporaryDirectory, "uploads");

const [{ db }, catalog, orders, carousel, auth, customerAccounts, storage, hanger] = await Promise.all([
  import("../src/db.js"),
  import("../src/catalog.js"),
  import("../src/orders.js"),
  import("../src/carousel.js"),
  import("../src/auth.js"),
  import("../src/customer-accounts.js"),
  import("../src/storage.js"),
  import("../src/hanger-media.js"),
]);

after(() => {
  db.close();
  rmSync(temporaryDirectory, { recursive: true, force: true });
});

test("catalog updates validate IDs and keep database writes atomic", async () => {
  await catalog.seedCatalog({
    categories: ["Men"],
    products: [{ id: 1, name: "Test shirt", category: "Men", price: 1000, mrp: 1200, stock: 5 }],
  });

  await assert.rejects(() => catalog.replaceProducts([
    { name: "Missing ID", category: "Men", price: 1000, mrp: 1200 },
  ]), /Every product must have an ID/);
  assert.equal((await catalog.getProducts()).length, 1);
  await assert.rejects(() => catalog.replaceCategories(["Women"]), /Move products out of Men/);
  assert.equal((await catalog.getCategories()).some((category) => category.name === "Men"), true);

  const created = await catalog.saveProduct({
    name: "Quick save shirt",
    category: "Men",
    price: 1100,
    mrp: 1300,
  });
  assert.ok(Number.isInteger(created.id));
  assert.equal(created.name, "Quick save shirt");

  const updated = await catalog.saveProduct({
    ...created,
    name: "Updated shirt",
    price: 1200,
    mrp: 1400,
  });
  assert.equal(updated.id, created.id);
  assert.equal(updated.name, "Updated shirt");
  assert.equal((await catalog.getProducts()).some((product) => product.name === "Test shirt"), true);
});

test("product image uploads are compressed and include responsive WebP variants", async () => {
  const source = await sharp({
    create: {
      width: 1800,
      height: 900,
      channels: 3,
      background: { r: 128, g: 96, b: 64 },
    },
  }).png().toBuffer();
  const uploaded = await catalog.uploadAdminProductImage({ buffer: source });
  assert.match(uploaded.image, /^\/uploads\/products\/[a-f0-9-]{36}\.webp$/);
  assert.ok(uploaded.imageSrcSet.includes("320w"));
  assert.ok(uploaded.imageSrcSet.includes("1280w"));
  assert.ok(uploaded.imageSrcSet.includes("1600w"));

  const baseImage = await storage.readProductImage(uploaded.image.split("/").pop());
  const baseMetadata = await sharp(baseImage.buffer).metadata();
  assert.equal(baseImage.contentType, "image/webp");
  assert.equal(baseMetadata.width, 1600);

  for (const [, path, width] of uploaded.imageSrcSet.matchAll(/(\/uploads\/products\/[^\s]+)\s+(\d+)w/g)) {
    const variant = await storage.readProductImage(path.split("/").pop());
    assert.equal((await sharp(variant.buffer).metadata()).width, Number(width));
  }
});

test("product video uploads preserve the original video", async () => {
  const source = Buffer.from("\x00\x00\x00\x18ftypisomoriginal-video-data", "binary");
  const uploaded = await catalog.uploadAdminProductMedia({ buffer: source });
  assert.match(uploaded.media, /^\/uploads\/products\/[a-f0-9-]{36}\.mp4$/);
  assert.equal(uploaded.type, "video");

  const savedVideo = await storage.readProductImage(uploaded.media.split("/").pop());
  assert.equal(savedVideo.contentType, "video/mp4");
  assert.deepEqual(savedVideo.buffer, source);
});

test("product GIF media uploads preserve the original GIF", async () => {
  const source = Buffer.from("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=", "base64");
  const uploaded = await catalog.uploadAdminProductMedia({ buffer: source });
  assert.match(uploaded.media, /^\/uploads\/products\/[a-f0-9-]{36}\.gif$/);
  assert.equal(uploaded.type, "animation");

  const savedGif = await storage.readProductImage(uploaded.media.split("/").pop());
  assert.equal(savedGif.contentType, "image/gif");
  assert.deepEqual(savedGif.buffer, source);
});

test("manual paid orders persist customer and dashboard totals", async () => {
  const saved = await orders.replaceOrders([{
    orderNumber: "RG-1234567",
    customerName: "Raja Customer",
    customerEmail: "customer@example.com",
    productId: 1,
    quantity: 1,
    total: 1150,
    paymentStatus: "Paid",
    orderStatus: "Processing",
    paymentMethod: "Cash",
  }]);

  assert.equal(saved.length, 1);
  assert.equal((await orders.getCustomers())[0].orderCount, 1);
  assert.equal((await orders.getDashboardSummary()).paidSales, 1150);
  await assert.rejects(() => orders.replaceOrders([{
    orderNumber: "RG-BAD",
    customerName: "No contact",
    productId: 1,
    quantity: 1,
  }]), /at least one customer contact/);
  assert.equal((await orders.getOrders()).length, 1);
});

test("carousel storage rejects more than eight slides without changing saved data", async () => {
  const defaults = [{
    id: "homepage-test",
    image: "/assets/test.jpg",
    alt: "Test banner",
  }];
  await carousel.seedCarouselSlides(defaults);
  const nineSlides = Array.from({ length: 9 }, (_, index) => ({
    id: `slide-${index}`,
    image: "/assets/test.jpg",
    alt: "Test banner",
  }));
  await assert.rejects(() => carousel.replaceCarouselSlides(nineSlides, []), /between 1 and 8/);
  assert.equal((await carousel.getCarouselSlides()).length, 1);
});

test("carousel storage accepts public image paths used by default storefront slides", async () => {
  const imagePath = "/images/hero/festive-1600.webp";
  const savedSlides = await carousel.replaceCarouselSlides([{
    id: "public-image-test",
    image: imagePath,
    alt: "Festive collection banner",
    sourceType: "url",
  }], []);

  assert.equal(savedSlides[0].image, imagePath);
  assert.equal(savedSlides[0].sourceType, "url");
});

test("hanger media stores only GIFs and supports replacing, ordering, and deleting them", async () => {
  const firstGif = Buffer.from("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=", "base64");
  const replacementGif = Buffer.from("R0lGODdhAQABAAD/ACwAAAAAAQABAAACADs=", "base64");
  const firstUpload = await hanger.uploadAdminAiHangerMedia([{ buffer: firstGif }]);
  const secondUpload = await hanger.uploadAdminAiHangerMedia([{ buffer: replacementGif }]);
  assert.equal(firstUpload.media.length, 1);
  assert.match(firstUpload.media[0].url, /^\/uploads\/products\/[a-f0-9-]{36}\.gif$/);

  const savedGif = await storage.readProductImage(firstUpload.media[0].url.split("/").pop());
  assert.equal(savedGif.contentType, "image/gif");
  assert.deepEqual(savedGif.buffer, firstGif);
  await assert.rejects(() => hanger.uploadAdminAiHangerMedia([{
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  }]), /GIF file/);

  const reordered = await hanger.reorderAdminAiHangerMedia([
    secondUpload.media[1].id,
    firstUpload.media[0].id,
  ]);
  assert.deepEqual(reordered.media.map((gif) => gif.id), [
    secondUpload.media[1].id,
    firstUpload.media[0].id,
  ]);
  const replaced = await hanger.uploadAdminAiHangerMedia(
    [{ buffer: replacementGif }],
    firstUpload.media[0].id,
  );
  assert.equal(replaced.media.length, 2);
  assert.equal(replaced.media[1].id, firstUpload.media[0].id);

  const deleted = await hanger.deleteAdminAiHangerMedia(secondUpload.media[1].id);
  assert.deepEqual(deleted.media.map((gif) => gif.id), [firstUpload.media[0].id]);
});

test("owner password hashes verify without storing plaintext", async () => {
  const password = "correct horse battery staple";
  const salt = randomBytes(16);
  const hash = await promisify(scrypt)(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  const encoded = `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
  assert.equal(await auth.verifyOwnerPassword(password, encoded), true);
  assert.equal(await auth.verifyOwnerPassword("incorrect password", encoded), false);
});

test("customer accounts use email sign-in and appear in the admin customer list", async () => {
  const account = await customerAccounts.createCustomerAccount({
    name: "Raja Customer",
    email: "Customer@Example.com ",
    password: "correct horse battery staple",
  });

  assert.equal(account.email, "customer@example.com");
  assert.equal("password_hash" in account, false);
  assert.equal(await customerAccounts.authenticateCustomerAccount(
    "CUSTOMER@example.com",
    "incorrect password",
  ), null);

  const signedIn = await customerAccounts.authenticateCustomerAccount(
    "customer@example.com",
    "correct horse battery staple",
  );
  assert.equal(signedIn.name, "Raja Customer");
  assert.equal((await orders.getCustomers()).some((customer) =>
    customer.email === "customer@example.com" &&
    customer.registered
  ), true);
  await assert.rejects(() => customerAccounts.createCustomerAccount({
    name: "Duplicate",
    email: "customer@example.com",
    password: "correct horse battery staple",
  }), { code: "EMAIL_IN_USE" });
  await assert.rejects(() => customerAccounts.createCustomerAccount({
    name: "Short password",
    email: "short@example.com",
    password: "short",
  }), /between 8 and 128 characters/);
});

test("catalog bootstrap does not recreate products after the last item is deleted", async () => {
  await catalog.replaceProducts([]);
  const bootstrapped = await catalog.seedCatalog({
    categories: ["Men"],
    products: [{ id: 1, name: "Old starter item", category: "Men", price: 1000, mrp: 1200 }],
  });

  assert.equal(bootstrapped.seeded, false);
  assert.deepEqual(bootstrapped.products, []);
});

test("catalog bootstrap assigns stable sample prices and stock to draft hanger products", async () => {
  const published = await catalog.saveProduct({
    name: "Published shirt",
    category: "Men",
    price: 1350,
    mrp: 1500,
    stock: 17,
  });
  const hangerProduct = {
    name: "Men hanger garment 01",
    type: "Men",
    category: "Men",
    price: 1,
    mrp: 1,
    stock: null,
    image: "/Men%20Cloth/1.webp",
    images: { front: "/Men%20Cloth/1.webp" },
    isDraft: true,
    hangerAsset: true,
    needsProductDetails: true,
    seedName: "Men hanger garment 01",
    seedPrice: 1,
  };

  await catalog.seedCatalog({ hangerProducts: [hangerProduct] });
  const draft = (await catalog.getProducts()).find((product) => product.hangerAsset);
  assert.ok(draft.price >= 500 && draft.price <= 2000);
  assert.equal(draft.mrp, draft.price);
  assert.ok(draft.stock >= 5 && draft.stock <= 12);
  assert.equal(draft.seedPrice, draft.price);
  assert.equal(draft.isDraft, true);

  await catalog.seedCatalog({ hangerProducts: [hangerProduct] });
  const repeatedDraft = (await catalog.getProducts()).find((product) => product.hangerAsset);
  assert.equal(repeatedDraft.price, draft.price);
  assert.equal(repeatedDraft.stock, draft.stock);

  const unchangedPublished = (await catalog.getProducts()).find((product) => product.id === published.id);
  assert.equal(unchangedPublished.price, 1350);
  assert.equal(unchangedPublished.stock, 17);
  assert.equal(unchangedPublished.isDraft, undefined);
});
