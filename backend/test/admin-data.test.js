import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, after } from "node:test";
import { promisify } from "node:util";
import { randomBytes, scrypt } from "node:crypto";

const temporaryDirectory = mkdtempSync(join(tmpdir(), "raja-garments-test-"));
process.env.DATABASE_PATH = join(temporaryDirectory, "test.sqlite");
process.env.UPLOADS_PATH = join(temporaryDirectory, "uploads");

const [{ db }, catalog, orders, carousel, auth, customerAccounts] = await Promise.all([
  import("../src/db.js"),
  import("../src/catalog.js"),
  import("../src/orders.js"),
  import("../src/carousel.js"),
  import("../src/auth.js"),
  import("../src/customer-accounts.js"),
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
