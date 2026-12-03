import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import multer from "multer";
import { db } from "./db.js";
import {
  attachSession,
  createLoginRateLimitCleanup,
  getCurrentOwner,
  issueCsrfToken,
  getCurrentCustomer,
  loginOwner,
  loginCustomer,
  logoutCustomer,
  logoutOwner,
  requireOwner,
  requireCustomer,
  requireTrustedMutation,
  signupCustomer,
  validateOwnerPasswordHash,
} from "./auth.js";
import {
  getCategories,
  getProducts,
  replaceCategories,
  replaceProducts,
  seedCatalog,
} from "./catalog.js";
import {
  getCarouselSlides,
  replaceCarouselSlides,
  seedCarouselSlides,
} from "./carousel.js";
import {
  getCustomers,
  getDashboardSummary,
  getOrders,
  replaceOrders,
} from "./orders.js";

const serverDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT || 3001);
const secureCookies = process.env.NODE_ENV === "production";
const appOrigin = process.env.APP_ORIGIN || "http://127.0.0.1:5173";

if (!process.env.ADMIN_USER_ID || !process.env.ADMIN_PASSWORD_HASH) {
  throw new Error("Set ADMIN_USER_ID and ADMIN_PASSWORD_HASH in backend/.env before starting the server.");
}
validateOwnerPasswordHash(process.env.ADMIN_PASSWORD_HASH);
if (new URL(appOrigin).origin !== appOrigin) {
  throw new Error("APP_ORIGIN must be an origin without a trailing path or slash.");
}
if (secureCookies && new URL(appOrigin).protocol !== "https:") {
  throw new Error("Set APP_ORIGIN to the HTTPS storefront origin when NODE_ENV=production.");
}

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 8, fields: 1, parts: 9 },
});

app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "5mb" }));
app.use(attachSession);
app.use(requireTrustedMutation);

app.get("/api/health", (request, response) => response.json({ status: "ok" }));
app.get("/api/auth/csrf", (request, response, next) => issueCsrfToken(request, response, secureCookies, next));
app.get("/api/auth/me", getCurrentOwner);
app.post("/api/auth/login", (request, response) => loginOwner(request, response, secureCookies));
app.post("/api/auth/logout", requireOwner, (request, response) => logoutOwner(request, response, secureCookies));
app.get("/api/auth/customer/me", getCurrentCustomer);
app.post("/api/auth/customer/signup", (request, response, next) => signupCustomer(request, response, secureCookies, next));
app.post("/api/auth/customer/login", (request, response) => loginCustomer(request, response, secureCookies));
app.post("/api/auth/customer/logout", requireCustomer, (request, response) => logoutCustomer(request, response, secureCookies));

app.get("/api/storefront/catalog", (request, response) => {
  response.json({ products: getProducts(), categories: getCategories().map((category) => category.name) });
});
app.get("/api/storefront/carousel", (request, response) => response.json(getCarouselSlides()));

app.get("/api/admin/bootstrap", requireOwner, (request, response) => {
  response.json({ complete: db.prepare("SELECT COUNT(*) AS count FROM products").get().count > 0 });
});
app.post("/api/admin/bootstrap", requireOwner, async (request, response) => {
  const catalog = seedCatalog({
    products: request.body?.products,
    categories: request.body?.categories,
  });
  const carousel = await seedCarouselSlides(request.body?.carousel);
  response.json({
    ...catalog,
    categories: catalog.categories.map((category) => category.name),
    carousel,
    summary: getDashboardSummary(),
    orders: getOrders(),
    customers: getCustomers(),
  });
});

app.get("/api/admin/products", requireOwner, (request, response) => response.json(getProducts()));
app.put("/api/admin/products", requireOwner, (request, response) => {
  response.json(replaceProducts(request.body?.products));
});
app.get("/api/admin/categories", requireOwner, (request, response) => response.json(getCategories().map((category) => category.name)));
app.put("/api/admin/categories", requireOwner, (request, response) => {
  response.json(replaceCategories(request.body?.categories).map((category) => category.name));
});
app.get("/api/admin/orders", requireOwner, (request, response) => response.json(getOrders()));
app.put("/api/admin/orders", requireOwner, (request, response) => {
  response.json(replaceOrders(request.body?.orders));
});
app.get("/api/admin/customers", requireOwner, (request, response) => response.json(getCustomers()));
app.get("/api/admin/summary", requireOwner, (request, response) => response.json(getDashboardSummary()));
app.get("/api/admin/carousel", requireOwner, (request, response) => response.json(getCarouselSlides()));
app.put("/api/admin/carousel", requireOwner, upload.array("images", 8), async (request, response) => {
  let slides;
  try {
    slides = JSON.parse(request.body?.slides || "");
  } catch (error) {
    return response.status(400).json({ error: "Carousel slide data is invalid." });
  }
  response.json(await replaceCarouselSlides(slides, request.files || []));
});

const uploadsDirectory = resolve(serverDirectory, process.env.UPLOADS_PATH || "./uploads");
await mkdir(uploadsDirectory, { recursive: true });
app.use("/uploads", express.static(uploadsDirectory, {
  dotfiles: "deny",
  immutable: true,
  maxAge: "1y",
  fallthrough: false,
}));

app.use((error, request, response, next) => {
  if (response.headersSent) return next(error);
  if (error instanceof multer.MulterError) {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return response.status(status).json({
      error: error.code === "LIMIT_FILE_SIZE"
        ? "Carousel images must be no larger than 8 MB each."
        : "Carousel upload exceeds the allowed file or field limit.",
    });
  }
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return response.status(400).json({ error: "Request body must contain valid JSON." });
  }
  console.error("API request failed.", error);
  return response.status(400).json({ error: error.message || "The request could not be completed." });
});

createLoginRateLimitCleanup();
const server = app.listen(port, () => {
  console.log(`Raja Garments API listening on http://127.0.0.1:${port}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
