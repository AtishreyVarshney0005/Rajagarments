import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { promisify } from "node:util";
import { randomBytes, scrypt } from "node:crypto";
import { test } from "node:test";

async function unusedPort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function createClient(baseUrl) {
  const csrfResponse = await fetch(`${baseUrl}/api/auth/csrf`);
  const cookie = csrfResponse.headers.get("set-cookie").split(";")[0];
  const { csrfToken } = await csrfResponse.json();
  return { baseUrl, cookie, csrfToken };
}

async function request(client, path, method = "GET", body) {
  const headers = { Cookie: client.cookie };
  if (method !== "GET") {
    headers.Origin = "http://127.0.0.1:5173";
    headers["X-CSRF-Token"] = client.csrfToken;
  }
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${client.baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const contentType = response.headers.get("content-type") || "";
  const payload = response.status === 204
    ? null
    : contentType.includes("application/json") ? await response.json() : await response.text();
  const sessionCookie = response.headers.get("set-cookie")?.split(";")[0];
  if (sessionCookie) client.cookie = sessionCookie;
  if (payload?.csrfToken) client.csrfToken = payload.csrfToken;
  return { response, payload };
}

async function uploadAvatar(client, bytes, type = "image/png", filename = "profile.png") {
  const formData = new FormData();
  formData.append("avatar", new Blob([bytes], { type }), filename);
  const response = await fetch(`${client.baseUrl}/api/customer/avatar`, {
    method: "POST",
    headers: {
      Cookie: client.cookie,
      Origin: "http://127.0.0.1:5173",
      "X-CSRF-Token": client.csrfToken,
    },
    body: formData,
  });
  return { response, payload: await response.json() };
}

async function signup(baseUrl, details) {
  const client = await createClient(baseUrl);
  const { response, payload } = await request(client, "/api/auth/customer/signup", "POST", details);
  assert.equal(response.status, 201);
  client.cookie = response.headers.get("set-cookie").split(";")[0];
  client.csrfToken = payload.csrfToken;
  return { client, payload };
}

test("customer account data, requests, and checkout configuration are owner-scoped", async () => {
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "raja-customer-api-test-"));
  const port = await unusedPort();
  const password = "test owner password 42";
  const salt = randomBytes(16);
  const passwordHash = await promisify(scrypt)(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  const server = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      APP_ORIGIN: "http://127.0.0.1:5173",
      ADMIN_USER_ID: "test-owner",
      ADMIN_PASSWORD_HASH: `scrypt$${salt.toString("hex")}$${passwordHash.toString("hex")}`,
      DATABASE_PATH: join(temporaryDirectory, "customer-api.sqlite"),
      UPLOADS_PATH: join(temporaryDirectory, "uploads"),
      CUSTOMER_AVATARS_PATH: join(temporaryDirectory, "customer-avatars"),
      RAZORPAY_KEY_ID: "",
      RAZORPAY_KEY_SECRET: "",
      RAZORPAY_WEBHOOK_SECRET: "",
    },
    stdio: "ignore",
  });

  try {
    const baseUrl = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (server.exitCode !== null) throw new Error(`Backend exited during startup with code ${server.exitCode}.`);
      try {
        const response = await fetch(`${baseUrl}/api/health`);
        if (response.ok) {
          ready = true;
          break;
        }
      } catch (error) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    assert.equal(ready, true);

    const owner = await createClient(baseUrl);
    const login = await request(owner, "/api/auth/login", "POST", { userId: "test-owner", password });
    assert.equal(login.response.status, 200);
    owner.cookie = login.response.headers.get("set-cookie").split(";")[0];
    owner.csrfToken = login.payload.csrfToken;

    const bootstrapped = await request(owner, "/api/admin/bootstrap", "POST", {
      categories: ["Men"],
      products: [{ id: 1, name: "Test shirt", category: "Men", price: 1000, mrp: 1200, stock: 5 }],
      carousel: [{ id: "account-test-banner", image: "/assets/test.jpg", alt: "Test banner" }],
    });
    assert.equal(bootstrapped.response.status, 200);
    const productImageBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/r4sAAAAASUVORK5CYII=",
      "base64",
    );
    const productImageForm = new FormData();
    productImageForm.append("image", new Blob([productImageBytes], { type: "image/png" }), "product.png");
    const uploadedProductImageResponse = await fetch(`${baseUrl}/api/admin/products/images`, {
      method: "POST",
      headers: {
        Cookie: owner.cookie,
        Origin: "http://127.0.0.1:5173",
        "X-CSRF-Token": owner.csrfToken,
      },
      body: productImageForm,
    });
    const uploadedProductImage = await uploadedProductImageResponse.json();
    assert.equal(uploadedProductImageResponse.status, 201);
    assert.match(uploadedProductImage.image, /^\/uploads\/products\/[a-f0-9-]{36}\.png$/);
    const storedProductImage = await fetch(`${baseUrl}${uploadedProductImage.image}`);
    assert.equal(storedProductImage.status, 200);
    assert.equal(storedProductImage.headers.get("content-type"), "image/png");
    const productCatalog = await request(owner, "/api/admin/products");
    const productWithImage = productCatalog.payload.map((product) =>
      product.id === 1
        ? {
          ...product,
          image: uploadedProductImage.image,
          images: Object.fromEntries(
            ["front", "left", "right", "back", "detail1", "detail2", "detail3"]
              .map((view) => [view, uploadedProductImage.image]),
          ),
        }
        : product,
    );
    const savedProductCatalog = await request(owner, "/api/admin/products", "PUT", { products: productWithImage });
    assert.equal(savedProductCatalog.response.status, 200);
    const savedProduct = savedProductCatalog.payload.find((product) => product.id === 1);
    assert.equal(savedProduct.image, uploadedProductImage.image);
    assert.equal(Object.keys(savedProduct.images).length, 7);
    const eightProductImages = productWithImage.map((product) => (
      product.id === 1
        ? { ...product, images: { ...product.images, detail4: uploadedProductImage.image } }
        : product
    ));
    const rejectedProductImages = await request(owner, "/api/admin/products", "PUT", { products: eightProductImages });
    assert.equal(rejectedProductImages.response.status, 400);
    const addedOrders = await request(owner, "/api/admin/orders", "PUT", { orders: [
      {
        orderNumber: "RG-TEST-ORDER1",
        customerName: "A Customer",
        customerEmail: "a@example.com",
        productId: 1,
        quantity: 1,
        total: 1000,
        paymentStatus: "Paid",
        orderStatus: "Delivered",
        paymentMethod: "Cash",
      },
      {
        orderNumber: "RG-TEST-ORDER2",
        customerName: "A Customer",
        customerEmail: "a@example.com",
        productId: 1,
        quantity: 1,
        total: 1000,
        paymentStatus: "Pending",
        orderStatus: "New",
        paymentMethod: "Cash on delivery",
      },
    ] });
    assert.equal(addedOrders.response.status, 200);

    const first = await signup(baseUrl, {
      name: "A Customer",
      email: "A@example.com",
      password: "customer password 42",
    });
    const second = await signup(baseUrl, {
      name: "B Customer",
      email: "b@example.com",
      password: "customer password 43",
    });

    let account = await request(first.client, "/api/customer/account");
    assert.equal(account.response.status, 200);
    assert.deepEqual(account.payload.orders.map((order) => order.orderNumber), [
      "RG-TEST-ORDER2",
      "RG-TEST-ORDER1",
    ]);

    let otherAccount = await request(second.client, "/api/customer/account");
    assert.equal(otherAccount.payload.orders.length, 0);
    const address = await request(first.client, "/api/customer/addresses", "POST", {
      fullName: "A Customer",
      phone: "+919876543210",
      addressLine1: "12 Main Road",
      city: "Sira",
      state: "Karnataka",
      postalCode: "572137",
      country: "India",
      isDefault: true,
    });
    assert.equal(address.response.status, 201);
    otherAccount = await request(second.client, "/api/customer/account");
    assert.equal(otherAccount.payload.addresses.length, 0);
    const otherAddressAttempt = await request(second.client, `/api/customer/addresses/${address.payload.id}`, "DELETE");
    assert.equal(otherAddressAttempt.response.status, 404);

    const wishlist = await request(first.client, "/api/customer/wishlist", "PUT", { productIds: [1] });
    assert.deepEqual(wishlist.payload.productIds, [1]);
    otherAccount = await request(second.client, "/api/customer/account");
    assert.equal(otherAccount.payload.wishlist.length, 0);

    const invalidBirthDate = await request(first.client, "/api/customer/profile", "PUT", {
      name: "A Customer Updated",
      email: "a@example.com",
      phone: "+919999999999",
      dateOfBirth: "1899-12-31",
    });
    assert.equal(invalidBirthDate.response.status, 400);
    const emailWithoutConfirmation = await request(first.client, "/api/customer/profile", "PUT", {
      name: "A Customer Updated",
      email: "a.updated@example.com",
      phone: "+919999999999",
      dateOfBirth: "1990-05-17",
    });
    assert.equal(emailWithoutConfirmation.response.status, 400);
    const emailAlreadyInUse = await request(first.client, "/api/customer/profile", "PUT", {
      name: "A Customer Updated",
      email: "b@example.com",
      phone: "+919999999999",
      dateOfBirth: "1990-05-17",
      currentPassword: "customer password 42",
    });
    assert.equal(emailAlreadyInUse.response.status, 400);
    const profile = await request(first.client, "/api/customer/profile", "PUT", {
      name: "A Customer Updated",
      email: "a.updated@example.com",
      phone: "+919999999999",
      dateOfBirth: "1990-05-17",
      currentPassword: "customer password 42",
    });
    assert.equal(profile.payload.customer.email, "a.updated@example.com");
    assert.equal(profile.payload.customer.phone, "+919999999999");
    assert.equal(profile.payload.customer.dateOfBirth, "1990-05-17");
    const adminCustomers = await request(owner, "/api/admin/customers");
    const updatedAdminCustomer = adminCustomers.payload.find((customer) => customer.email === "a.updated@example.com");
    assert.equal(updatedAdminCustomer.dateOfBirth, "1990-05-17");
    assert.equal(updatedAdminCustomer.phone, "+919999999999");
    const updatedAdminOrders = await request(owner, "/api/admin/orders");
    assert.equal(updatedAdminOrders.payload.find((order) => order.orderNumber === "RG-TEST-ORDER2").customerEmail, "a.updated@example.com");

    const invalidAvatar = await uploadAvatar(first.client, Buffer.from("<svg></svg>"), "image/svg+xml", "profile.svg");
    assert.equal(invalidAvatar.response.status, 400);
    const imageBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/r4sAAAAASUVORK5CYII=",
      "base64",
    );
    const uploadedAvatar = await uploadAvatar(first.client, imageBytes);
    assert.equal(uploadedAvatar.response.status, 200);
    assert.equal(uploadedAvatar.payload.customer.avatarUrl, "/api/customer/avatar");
    otherAccount = await request(second.client, "/api/customer/account");
    assert.equal(otherAccount.payload.customer.avatarUrl, "");
    const savedAvatarResponse = await fetch(`${baseUrl}${uploadedAvatar.payload.customer.avatarUrl}`, {
      headers: { Cookie: first.client.cookie },
    });
    assert.equal(savedAvatarResponse.status, 200);
    const privateAvatarAttempt = await fetch(`${baseUrl}${uploadedAvatar.payload.customer.avatarUrl}`, {
      headers: { Cookie: second.client.cookie },
    });
    assert.equal(privateAvatarAttempt.status, 404);
    const removedAvatar = await request(first.client, "/api/customer/avatar", "DELETE");
    assert.equal(removedAvatar.payload.customer.avatarUrl, "");

    const invoice = await request(first.client, "/api/customer/orders/RG-TEST-ORDER1/invoice");
    assert.equal(invoice.response.status, 200);
    assert.match(invoice.response.headers.get("content-disposition"), /attachment/);
    const hiddenInvoice = await request(second.client, "/api/customer/orders/RG-TEST-ORDER1/invoice");
    assert.equal(hiddenInvoice.response.status, 404);

    const newCoupon = await request(owner, "/api/admin/coupons", "POST", {
      code: "WELCOME10",
      description: "Welcome offer",
      discountType: "percent",
      discountValue: 10,
      minimumOrder: 500,
      active: true,
    });
    assert.equal(newCoupon.response.status, 201);
    account = await request(first.client, "/api/customer/account");
    assert.equal(account.payload.coupons[0].code, "WELCOME10");

    const ticket = await request(first.client, "/api/customer/support-tickets", "POST", {
      subject: "Delivery help",
      message: "Please confirm my delivery window.",
    });
    assert.equal(ticket.response.status, 201);
    otherAccount = await request(second.client, "/api/customer/account");
    assert.equal(otherAccount.payload.tickets.length, 0);
    const tickets = await request(owner, "/api/admin/support-tickets");
    const updatedTicket = await request(owner, `/api/admin/support-tickets/${ticket.payload.id}`, "PUT", {
      status: "In progress",
      adminReply: "We are checking with the courier.",
    });
    assert.equal(updatedTicket.payload.status, "In progress");
    account = await request(first.client, "/api/customer/account");
    assert.equal(account.payload.tickets[0].adminReply, "We are checking with the courier.");
    assert.ok(account.payload.notifications.length > 0);
    assert.equal(tickets.response.status, 200);

    const currentOrders = await request(owner, "/api/admin/orders");
    const deliveredOrder = currentOrders.payload.find((order) => order.orderNumber === "RG-TEST-ORDER1");
    const savedReview = await request(first.client, "/api/customer/reviews", "POST", {
      productId: 1,
      orderNumber: deliveredOrder.orderNumber,
      rating: 5,
      review: "Great quality.",
    });
    assert.equal(savedReview.response.status, 201);
    let publicReviews = await request(first.client, "/api/storefront/products/1/reviews");
    assert.equal(publicReviews.payload.length, 1);
    const adminReviews = await request(owner, "/api/admin/customer-reviews");
    assert.equal(adminReviews.payload.length, 1);
    const rejectedReview = await request(owner, `/api/admin/customer-reviews/${savedReview.payload.id}`, "PUT", {
      status: "Rejected",
    });
    assert.equal(rejectedReview.payload.status, "Rejected");
    publicReviews = await request(first.client, "/api/storefront/products/1/reviews");
    assert.equal(publicReviews.payload.length, 0);
    await request(owner, `/api/admin/customer-reviews/${savedReview.payload.id}`, "PUT", { status: "Approved" });
    assert.equal((await request(first.client, "/api/customer/requests", "POST", {
      orderNumber: deliveredOrder.orderNumber,
      type: "exchange",
      reason: "I need a different size.",
    })).response.status, 201);
    const requests = await request(owner, "/api/admin/customer-requests");
    assert.equal(requests.payload.length, 1);
    const updatedRequest = await request(owner, `/api/admin/customer-requests/${requests.payload[0].id}`, "PUT", {
      status: "Approved",
      adminNote: "Please send the item back with original tags.",
    });
    assert.equal(updatedRequest.payload.status, "Approved");

    const cancellation = await request(first.client, "/api/customer/orders/RG-TEST-ORDER2/cancel", "POST", {});
    assert.equal(cancellation.response.status, 200);
    assert.equal(cancellation.payload.order.orderStatus, "Cancelled");
    const missingGateway = await request(first.client, "/api/customer/checkout/orders", "POST", {
      addressId: address.payload.id,
      items: [{ productId: 1, quantity: 1 }],
    });
    assert.equal(missingGateway.response.status, 503);
    assert.match(missingGateway.payload.error, /Razorpay is not configured/);
    const savedCoupon = await request(owner, "/api/admin/coupons", "POST", {
      code: "SAVE10",
      description: "Ten percent off",
      discountType: "percent",
      discountValue: 10,
      minimumOrder: 500,
      maxUses: 2,
    });
    assert.equal(savedCoupon.response.status, 201);
    await request(owner, "/api/admin/coupons", "POST", {
      code: "MIN1500",
      description: "Minimum order coupon",
      discountType: "fixed",
      discountValue: 100,
      minimumOrder: 1500,
    });
    const invalidCouponOrder = await request(first.client, "/api/customer/checkout/orders", "POST", {
      addressId: address.payload.id,
      paymentMethod: "COD",
      couponCode: "NOTREAL",
      items: [{ productId: 1, quantity: 1 }],
    });
    assert.equal(invalidCouponOrder.response.status, 400);
    const belowMinimumOrder = await request(first.client, "/api/customer/checkout/orders", "POST", {
      addressId: address.payload.id,
      paymentMethod: "COD",
      couponCode: "MIN1500",
      items: [{ productId: 1, quantity: 1 }],
    });
    assert.equal(belowMinimumOrder.response.status, 400);
    assert.match(belowMinimumOrder.payload.error, /minimum order/i);
    const stockBeforeCod = (await request(owner, "/api/admin/products"))
      .payload.find((product) => product.id === 1).stock;
    const codOrder = await request(first.client, "/api/customer/checkout/orders", "POST", {
      addressId: address.payload.id,
      paymentMethod: "COD",
      couponCode: "save10",
      items: [{ productId: 1, quantity: 1 }],
    });
    assert.equal(codOrder.response.status, 201);
    assert.equal(codOrder.payload.paymentMethod, "COD");
    const codOrderDetails = (await request(first.client, "/api/customer/account"))
      .payload.orders.find((order) => order.orderNumber === codOrder.payload.orderNumber);
    assert.equal(codOrderDetails.paymentMethod, "COD");
    assert.equal(codOrderDetails.paymentStatus, "Pending");
    assert.equal(codOrderDetails.orderStatus, "New");
    assert.equal(codOrderDetails.couponCode, "SAVE10");
    assert.equal(codOrderDetails.discount, 100);
    assert.equal(codOrderDetails.total, 900);
    assert.equal((await request(owner, "/api/admin/coupons"))
      .payload.find((coupon) => coupon.code === "SAVE10").usesCount, 1);
    assert.equal((await request(owner, "/api/admin/products"))
      .payload.find((product) => product.id === 1).stock, stockBeforeCod - 1);
    const cancelledCodOrder = await request(
      first.client,
      `/api/customer/orders/${encodeURIComponent(codOrder.payload.orderNumber)}/cancel`,
      "POST",
      {},
    );
    assert.equal(cancelledCodOrder.payload.order.orderStatus, "Cancelled");
    assert.equal((await request(owner, "/api/admin/products"))
      .payload.find((product) => product.id === 1).stock, stockBeforeCod);

    const secondSession = await createClient(baseUrl);
    const secondLogin = await request(secondSession, "/api/auth/customer/login", "POST", {
      email: "a.updated@example.com",
      password: "customer password 42",
    });
    assert.equal(secondLogin.response.status, 200);
    secondSession.cookie = secondLogin.response.headers.get("set-cookie").split(";")[0];
    secondSession.csrfToken = secondLogin.payload.csrfToken;
    const changePassword = await request(first.client, "/api/customer/password", "PUT", {
      currentPassword: "customer password 42",
      newPassword: "new customer password 44",
    });
    assert.equal(changePassword.response.status, 200);
    assert.equal((await request(secondSession, "/api/customer/account")).response.status, 401);

    const reLogin = await createClient(baseUrl);
    const customerLogin = await request(reLogin, "/api/auth/customer/login", "POST", {
      email: "a.updated@example.com",
      password: "new customer password 44",
    });
    assert.equal(customerLogin.response.status, 200);
  } finally {
    server.kill("SIGTERM");
    await new Promise((resolve) => {
      if (server.exitCode !== null) return resolve();
      server.once("exit", resolve);
    });
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});
