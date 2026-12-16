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

test("owner authentication protects admin APIs and bootstrap seeds storefront data", async () => {
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "raja-garments-api-test-"));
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
      DATABASE_PATH: join(temporaryDirectory, "api.sqlite"),
      UPLOADS_PATH: join(temporaryDirectory, "uploads"),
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
    assert.equal(ready, true, "backend server should become ready");

    const csrfResponse = await fetch(`${baseUrl}/api/auth/csrf`);
    const anonymousCookie = csrfResponse.headers.get("set-cookie").split(";")[0];
    const { csrfToken } = await csrfResponse.json();
    const existingSessionCsrfResponse = await fetch(`${baseUrl}/api/auth/csrf`, {
      headers: { Cookie: anonymousCookie },
    });
    assert.equal(existingSessionCsrfResponse.status, 200);
    assert.equal((await existingSessionCsrfResponse.json()).csrfToken, csrfToken);
    const unauthenticated = await fetch(`${baseUrl}/api/admin/summary`);
    assert.equal(unauthenticated.status, 401);

    const localhostSignup = await fetch(`${baseUrl}/api/auth/customer/signup`, {
      method: "POST",
      headers: {
        Origin: "http://localhost:5173",
        Cookie: anonymousCookie,
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken,
      },
      body: JSON.stringify({
        name: "Test Customer",
        email: "invalid-email",
        password: "customer password 42",
      }),
    });
    assert.equal(localhostSignup.status, 400);
    assert.equal((await localhostSignup.json()).error, "Enter a valid email address.");

    const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: anonymousCookie,
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken,
      },
      body: JSON.stringify({ userId: "test-owner", password }),
    });
    assert.equal(loginResponse.status, 200);
    const ownerCookie = loginResponse.headers.get("set-cookie").split(";")[0];
    const login = await loginResponse.json();

    const bootstrapResponse = await fetch(`${baseUrl}/api/admin/bootstrap`, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: ownerCookie,
        "Content-Type": "application/json",
        "X-CSRF-Token": login.csrfToken,
      },
      body: JSON.stringify({
        categories: ["Men"],
        products: [{ id: 1, name: "Test shirt", category: "Men", price: 1000, mrp: 1200 }],
        hangerProducts: [{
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
        }],
        carousel: [{ id: "test-banner", image: "/assets/test.jpg", alt: "Test banner" }],
      }),
    });
    assert.equal(bootstrapResponse.status, 200);
    const bootstrap = await bootstrapResponse.json();
    assert.equal(bootstrap.products.length, 2);
    const sampleProduct = bootstrap.products.find((product) => product.hangerAsset);
    assert.equal(sampleProduct.isDraft, true);
    assert.ok(sampleProduct.price >= 500 && sampleProduct.price <= 2000);
    assert.ok(sampleProduct.stock >= 5 && sampleProduct.stock <= 12);
    assert.equal(bootstrap.carousel.length, 1);

    const repeatedBootstrapResponse = await fetch(`${baseUrl}/api/admin/bootstrap`, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: ownerCookie,
        "Content-Type": "application/json",
        "X-CSRF-Token": login.csrfToken,
      },
      body: JSON.stringify({
        categories: ["Men"],
        products: [{ id: 1, name: "Test shirt", category: "Men", price: 1000, mrp: 1200 }],
        hangerProducts: [{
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
        }],
        carousel: [{ id: "test-banner", image: "/assets/test.jpg", alt: "Test banner" }],
      }),
    });
    assert.equal(repeatedBootstrapResponse.status, 200);
    assert.equal((await repeatedBootstrapResponse.json()).products.length, 2);

    const robotsResponse = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsResponse.status, 200);
    assert.match(robotsResponse.headers.get("content-type"), /text\/plain/);
    assert.match(await robotsResponse.text(), /Sitemap: http:\/\/127\.0\.0\.1:5173\/sitemap\.xml/);

    const sitemapResponse = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sitemapResponse.status, 200);
    assert.match(sitemapResponse.headers.get("content-type"), /application\/xml/);
    const sitemap = await sitemapResponse.text();
    assert.match(sitemap, /<loc>http:\/\/127\.0\.0\.1:5173\/products\?category=Men<\/loc>/);
    assert.match(sitemap, /<loc>http:\/\/127\.0\.0\.1:5173\/products\/1<\/loc>/);
    assert.match(sitemap, /<loc>http:\/\/127\.0\.0\.1:5173\/products\/2<\/loc>/);

    const createProductResponse = await fetch(`${baseUrl}/api/admin/products`, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: ownerCookie,
        "Content-Type": "application/json",
        "X-CSRF-Token": login.csrfToken,
      },
      body: JSON.stringify({
        name: "Quick save product",
        category: "Men",
        price: 1200,
        mrp: 1400,
      }),
    });
    assert.equal(createProductResponse.status, 201);
    const createdProduct = await createProductResponse.json();
    assert.ok(Number.isInteger(createdProduct.id));

    const updateProductResponse = await fetch(`${baseUrl}/api/admin/products/${createdProduct.id}`, {
      method: "PUT",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: ownerCookie,
        "Content-Type": "application/json",
        "X-CSRF-Token": login.csrfToken,
      },
      body: JSON.stringify({ ...createdProduct, name: "Quick save product updated" }),
    });
    assert.equal(updateProductResponse.status, 200);
    assert.equal((await updateProductResponse.json()).name, "Quick save product updated");
    const savedProducts = await (await fetch(`${baseUrl}/api/admin/products`, {
      headers: { Cookie: ownerCookie },
    })).json();
    assert.equal(savedProducts.length, 3);

    const customerCsrfResponse = await fetch(`${baseUrl}/api/auth/csrf`);
    const customerAnonymousCookie = customerCsrfResponse.headers.get("set-cookie").split(";")[0];
    const { csrfToken: customerCsrfToken } = await customerCsrfResponse.json();
    const signupResponse = await fetch(`${baseUrl}/api/auth/customer/signup`, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: customerAnonymousCookie,
        "Content-Type": "application/json",
        "X-CSRF-Token": customerCsrfToken,
      },
      body: JSON.stringify({
        name: "Test Customer",
        email: "Customer@Example.com",
        password: "customer password 42",
      }),
    });
    assert.equal(signupResponse.status, 201);
    const signup = await signupResponse.json();
    const customerCookie = signupResponse.headers.get("set-cookie").split(";")[0];
    assert.equal(signup.customer.email, "customer@example.com");
    assert.equal("password_hash" in signup.customer, false);

    const currentCustomerResponse = await fetch(`${baseUrl}/api/auth/customer/me`, {
      headers: { Cookie: customerCookie },
    });
    assert.equal((await currentCustomerResponse.json()).customer.name, "Test Customer");

    const adminCustomersResponse = await fetch(`${baseUrl}/api/admin/customers`, {
      headers: { Cookie: ownerCookie },
    });
    const adminCustomers = await adminCustomersResponse.json();
    assert.equal(adminCustomersResponse.status, 200);
    assert.equal(adminCustomers.some((customer) =>
      customer.email === "customer@example.com" &&
      customer.name === "Test Customer" &&
      customer.registered &&
      Boolean(customer.createdAt) &&
      Boolean(customer.lastLoginAt)
    ), true);

    const customerLogoutResponse = await fetch(`${baseUrl}/api/auth/customer/logout`, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: customerCookie,
        "X-CSRF-Token": signup.csrfToken,
      },
    });
    assert.equal(customerLogoutResponse.status, 200);

    const reloginCsrfResponse = await fetch(`${baseUrl}/api/auth/csrf`);
    const reloginCookie = reloginCsrfResponse.headers.get("set-cookie").split(";")[0];
    const { csrfToken: reloginCsrfToken } = await reloginCsrfResponse.json();
    const customerLoginResponse = await fetch(`${baseUrl}/api/auth/customer/login`, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: reloginCookie,
        "Content-Type": "application/json",
        "X-CSRF-Token": reloginCsrfToken,
      },
      body: JSON.stringify({ email: "customer@example.com", password: "customer password 42" }),
    });
    assert.equal(customerLoginResponse.status, 200);

    const carouselForm = new FormData();
    carouselForm.append("slides", JSON.stringify([{
      id: "uploaded-banner",
      alt: "Uploaded test banner",
      sourceType: "upload",
      uploadIndex: 0,
    }]));
    carouselForm.append("images", new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" }), "banner.jpg");
    const carouselResponse = await fetch(`${baseUrl}/api/admin/carousel`, {
      method: "PUT",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: ownerCookie,
        "X-CSRF-Token": login.csrfToken,
      },
      body: carouselForm,
    });
    assert.equal(carouselResponse.status, 200);
    const uploadedSlides = await carouselResponse.json();
    assert.equal(uploadedSlides[0].sourceType, "upload");
    const uploadedImage = await fetch(`${baseUrl}${uploadedSlides[0].image}`);
    assert.equal(uploadedImage.status, 200);

    const publicCatalog = await fetch(`${baseUrl}/api/storefront/catalog`);
    const storefront = await publicCatalog.json();
    assert.equal(storefront.products[0].name, "Test shirt");
    assert.equal(storefront.products.length, 3);
    assert.equal(storefront.products.find((product) => product.hangerAsset)?.isDraft, true);
    assert.equal(storefront.hangerProducts.length, 1);
    assert.equal(storefront.hangerProducts[0].image, "/Men%20Cloth/1.webp");

    const deleteDraftResponse = await fetch(`${baseUrl}/api/admin/products`, {
      method: "PUT",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: ownerCookie,
        "Content-Type": "application/json",
        "X-CSRF-Token": login.csrfToken,
      },
      body: JSON.stringify({
        products: savedProducts.filter((product) => !product.hangerAsset),
      }),
    });
    assert.equal(deleteDraftResponse.status, 200);
    const afterDeleteBootstrap = await fetch(`${baseUrl}/api/admin/bootstrap`, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: ownerCookie,
        "Content-Type": "application/json",
        "X-CSRF-Token": login.csrfToken,
      },
      body: JSON.stringify({
        categories: ["Men"],
        products: [{ id: 1, name: "Test shirt", category: "Men", price: 1000, mrp: 1200 }],
        hangerProducts: [{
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
        }],
        carousel: [{ id: "test-banner", image: "/assets/test.jpg", alt: "Test banner" }],
      }),
    });
    assert.equal(afterDeleteBootstrap.status, 200);
    const adminAfterDelete = await afterDeleteBootstrap.json();
    assert.equal(adminAfterDelete.products.some((product) => product.hangerAsset), false);

    const defaultHangerMedia = await fetch(`${baseUrl}/api/storefront/ai-hanger/media`);
    assert.deepEqual(await defaultHangerMedia.json(), { media: [] });
    const unauthenticatedCsrfResponse = await fetch(`${baseUrl}/api/auth/csrf`);
    const unauthenticatedCookie = unauthenticatedCsrfResponse.headers.get("set-cookie").split(";")[0];
    const { csrfToken: unauthenticatedCsrfToken } = await unauthenticatedCsrfResponse.json();
    const unauthenticatedHangerUpload = await fetch(`${baseUrl}/api/admin/ai-hanger/media`, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: unauthenticatedCookie,
        "X-CSRF-Token": unauthenticatedCsrfToken,
      },
    });
    assert.equal(unauthenticatedHangerUpload.status, 401);

    const hangerGif = Buffer.from("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=", "base64");
    const hangerForm = new FormData();
    hangerForm.append("media", new Blob([hangerGif], { type: "image/gif" }), "hanger-one.gif");
    hangerForm.append("media", new Blob([hangerGif], { type: "image/gif" }), "hanger-two.gif");
    const hangerUploadResponse = await fetch(`${baseUrl}/api/admin/ai-hanger/media`, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: ownerCookie,
        "X-CSRF-Token": login.csrfToken,
      },
      body: hangerForm,
    });
    assert.equal(hangerUploadResponse.status, 201);
    const uploadedHangerMedia = await hangerUploadResponse.json();
    assert.equal(uploadedHangerMedia.media.length, 2);
    const servedHangerGif = await fetch(`${baseUrl}${uploadedHangerMedia.media[0].url}`);
    assert.equal(servedHangerGif.status, 200);
    assert.equal(servedHangerGif.headers.get("content-type"), "image/gif");
    assert.deepEqual(Buffer.from(await servedHangerGif.arrayBuffer()), hangerGif);

    const originalVideo = Buffer.from("\x00\x00\x00\x18ftypisomoriginal-video-data", "binary");
    const videoForm = new FormData();
    videoForm.append("media", new Blob([originalVideo], { type: "video/mp4" }), "product.mp4");
    const productVideoResponse = await fetch(`${baseUrl}/api/admin/products/media`, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        Cookie: ownerCookie,
        "X-CSRF-Token": login.csrfToken,
      },
      body: videoForm,
    });
    assert.equal(productVideoResponse.status, 201);
    const productVideo = await productVideoResponse.json();
    assert.match(productVideo.media, /^\/uploads\/products\/[a-f0-9-]{36}\.mp4$/);
    assert.equal(productVideo.type, "video");
    const servedProductVideo = await fetch(`${baseUrl}${productVideo.media}`);
    assert.equal(servedProductVideo.headers.get("content-type"), "video/mp4");
    assert.deepEqual(Buffer.from(await servedProductVideo.arrayBuffer()), originalVideo);

    const invalidOrigin = await fetch(`${baseUrl}/api/admin/products`, {
      method: "PUT",
      headers: {
        Origin: "https://attacker.example",
        Cookie: ownerCookie,
        "Content-Type": "application/json",
        "X-CSRF-Token": login.csrfToken,
      },
      body: JSON.stringify({ products: [] }),
    });
    assert.equal(invalidOrigin.status, 403);
  } finally {
    server.kill("SIGTERM");
    await new Promise((resolve) => {
      if (server.exitCode !== null) return resolve();
      server.once("exit", resolve);
    });
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});
