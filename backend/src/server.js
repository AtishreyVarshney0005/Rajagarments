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
  changeCustomerPassword,
  deleteCustomerAvatar,
  readCustomerAvatar,
  updateCustomerAvatar,
  updateCustomerProfile,
} from "./customer-accounts.js";
import {
  addRecentlyViewedProduct,
  createCustomerRequest,
  createCustomerTicket,
  deleteAdminCoupon,
  deleteCustomerAddress,
  getAdminCoupons,
  getAdminCustomerRequests,
  getAdminCustomerReviews,
  getAdminSupportTickets,
  getCustomerAccountData,
  getCustomerOrder,
  getPublicProductReviews,
  markCustomerNotificationRead,
  saveAdminCoupon,
  saveCustomerAddress,
  setCustomerWishlist,
  submitCustomerReview,
  updateAdminCustomerRequest,
  updateAdminCustomerReview,
  updateAdminSupportTicket,
} from "./customer-data.js";
import {
  cancelAndRefundCustomerOrder,
  createCustomerCheckout,
  handleRazorpayWebhook,
  verifyCustomerCheckout,
} from "./customer-checkout.js";
import { verifyRazorpayWebhookSignature } from "./payments.js";
import {
  getCategories,
  getProducts,
  replaceCategories,
  replaceProducts,
  saveProduct,
  seedCatalog,
  uploadAdminProductImage,
  uploadAdminProductMedia,
} from "./catalog.js";
import {
  deleteAdminAiHangerMedia,
  getAiHangerMedia,
  reorderAdminAiHangerMedia,
  uploadAdminAiHangerMedia,
} from "./hanger-media.js";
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
import { initializeStorage, readCarouselImage, readProductImage, usesRemoteStorage } from "./storage.js";

const serverDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT || 3001);
const secureCookies = process.env.NODE_ENV === "production";
const appOrigin = process.env.APP_ORIGIN || "http://127.0.0.1:5173";

function isStorefrontProduct(product) {
  return !product.isDraft || (product.hangerAsset && product.needsProductDetails);
}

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
await initializeStorage();

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 8, fields: 1, parts: 9 },
});
const hangerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 10, fields: 0, parts: 10 },
});

app.disable("x-powered-by");
app.use(helmet());
app.post("/api/payments/razorpay/webhook", express.raw({ type: "application/json", limit: "1mb" }), async (request, response, next) => {
  try {
    if (!verifyRazorpayWebhookSignature(request.body, request.get("x-razorpay-signature"))) {
      return response.status(401).json({ error: "Razorpay webhook signature is invalid." });
    }
    let event;
    try {
      event = JSON.parse(request.body.toString("utf8"));
    } catch (error) {
      return response.status(400).json({ error: "Razorpay webhook body is invalid." });
    }
    const eventId = request.get("x-razorpay-event-id");
    if (eventId && eventId.length <= 100) {
      const inserted = (await (db.prepare(`
        INSERT INTO razorpay_webhook_events(event_id, event_type)
        VALUES (?, ?)
        ON CONFLICT(event_id) DO NOTHING
      `).run(eventId, String(event.event || "unknown").slice(0, 100))));
      if (!inserted.changes) return response.status(200).json({ received: true, duplicate: true });
    }
    try {
      await (await (handleRazorpayWebhook(event)));
    } catch (error) {
      if (eventId && eventId.length <= 100) {
        (await (db.prepare("DELETE FROM razorpay_webhook_events WHERE event_id = ?").run(eventId)));
      }
      throw error;
    }
    return response.status(200).json({ received: true });
  } catch (error) {
    return next(error);
  }
});
app.use(express.json({ limit: "5mb" }));
app.use(attachSession);
app.use(requireTrustedMutation);
app.use(["/api/customer", "/api/auth/customer"], (request, response, next) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Vary", "Cookie");
  next();
});

app.get("/api/health", (request, response) => response.json({ status: "ok" }));
app.get("/api/auth/csrf", async (request, response, next) => (await (issueCsrfToken(request, response, secureCookies, next))));
app.get("/api/auth/me", getCurrentOwner);
app.post("/api/auth/login", async (request, response) => (await (loginOwner(request, response, secureCookies))));
app.post("/api/auth/logout", requireOwner, async (request, response) => (await (logoutOwner(request, response, secureCookies))));
app.get("/api/auth/customer/me", getCurrentCustomer);
app.post("/api/auth/customer/signup", async (request, response, next) => (await (signupCustomer(request, response, secureCookies, next))));
app.post("/api/auth/customer/login", async (request, response) => (await (loginCustomer(request, response, secureCookies))));
app.post("/api/auth/customer/logout", requireCustomer, async (request, response) => (await (logoutCustomer(request, response, secureCookies))));
app.get("/api/customer/account", requireCustomer, async (request, response) =>
  response.json((await (getCustomerAccountData(request.session.customer_id)))));
app.put("/api/customer/profile", requireCustomer, async (request, response, next) => {
  try {
    return response.json({ customer: await (await (updateCustomerProfile(request.session.customer_id, request.body || {}))) });
  } catch (error) {
    return next(error);
  }
});
app.post("/api/customer/avatar", requireCustomer, upload.single("avatar"), async (request, response, next) => {
  try {
    if (!request.file) return response.status(400).json({ error: "Choose a profile photo to upload." });
    return response.json({ customer: await (await (updateCustomerAvatar(request.session.customer_id, request.file))) });
  } catch (error) {
    return next(error);
  }
});
app.delete("/api/customer/avatar", requireCustomer, async (request, response, next) => {
  try {
    return response.json({ customer: await (await (deleteCustomerAvatar(request.session.customer_id))) });
  } catch (error) {
    return next(error);
  }
});
app.get("/api/customer/avatar", requireCustomer, async (request, response, next) => {
  try {
    const image = await (await (readCustomerAvatar(request.session.customer_id)));
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    return response.type(image.contentType).send(image.buffer);
  } catch (error) {
    return next(error);
  }
});
app.put("/api/customer/password", requireCustomer, async (request, response, next) => {
  try {
    await (await (changeCustomerPassword(
      request.session.customer_id,
      request.body?.currentPassword,
      request.body?.newPassword,
    )));
    (await (db.prepare("DELETE FROM sessions WHERE customer_id = ? AND session_hash <> ?")
      .run(request.session.customer_id, request.session.session_hash)));
    return response.json({ updated: true });
  } catch (error) {
    return next(error);
  }
});
app.get("/api/customer/addresses", requireCustomer, async (request, response) =>
  response.json((await (getCustomerAccountData(request.session.customer_id))).addresses));
app.post("/api/customer/addresses", requireCustomer, async (request, response) =>
  response.status(201).json((await (saveCustomerAddress(request.session.customer_id, request.body)))));
app.put("/api/customer/addresses/:id", requireCustomer, async (request, response) =>
  response.json((await (saveCustomerAddress(request.session.customer_id, request.body, Number(request.params.id))))));
app.delete("/api/customer/addresses/:id", requireCustomer, async (request, response) => {
  (await (deleteCustomerAddress(request.session.customer_id, Number(request.params.id))));
  response.status(204).end();
});
app.put("/api/customer/wishlist", requireCustomer, async (request, response) =>
  response.json({ productIds: (await (setCustomerWishlist(request.session.customer_id, request.body?.productIds))) }));
app.post("/api/customer/recently-viewed", requireCustomer, async (request, response) => {
  (await (addRecentlyViewedProduct(request.session.customer_id, request.body?.productId)));
  response.status(204).end();
});
app.post("/api/customer/notifications/:id/read", requireCustomer, async (request, response) => {
  (await (markCustomerNotificationRead(request.session.customer_id, Number(request.params.id))));
  response.status(204).end();
});
app.post("/api/customer/requests", requireCustomer, async (request, response) =>
  response.status(201).json((await (createCustomerRequest(request.session.customer_id, request.body)))));
app.post("/api/customer/support-tickets", requireCustomer, async (request, response) =>
  response.status(201).json((await (createCustomerTicket(request.session.customer_id, request.body)))));
app.post("/api/customer/reviews", requireCustomer, async (request, response) =>
  response.status(201).json((await (submitCustomerReview(request.session.customer_id, request.body)))));
app.post("/api/customer/checkout/orders", requireCustomer, async (request, response, next) => {
  try {
    return response.status(201).json(await (await (createCustomerCheckout(request.session.customer_id, request.body))));
  } catch (error) {
    return next(error);
  }
});
app.post("/api/customer/checkout/verify", requireCustomer, async (request, response, next) => {
  try {
    const orderNumber = await (await (verifyCustomerCheckout(request.session.customer_id, request.body)));
    return response.json({ order: (await (getCustomerOrder(request.session.customer_id, orderNumber))) });
  } catch (error) {
    return next(error);
  }
});
app.post("/api/customer/orders/:orderNumber/cancel", requireCustomer, async (request, response, next) => {
  try {
    const order = await (await (cancelAndRefundCustomerOrder(request.session.customer_id, request.params.orderNumber)));
    return response.json({ order });
  } catch (error) {
    return next(error);
  }
});
app.get("/api/customer/orders/:orderNumber/invoice", requireCustomer, async (request, response) => {
  const order = (await (getCustomerOrder(request.session.customer_id, request.params.orderNumber)));
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  })[character]);
  const lines = order.items.map((item) => `
    <tr><td>${escapeHtml(item.productName)}${item.size ? ` (${escapeHtml(item.size)})` : ""}</td>
    <td>${item.quantity}</td><td>₹${item.unitPrice}</td><td>₹${item.unitPrice * item.quantity}</td></tr>
  `).join("");
  const address = order.shippingAddress;
  const delivery = [
    address.fullName, address.phone, address.addressLine1, address.addressLine2,
    address.city, address.state, address.postalCode, address.country,
  ].filter(Boolean).map(escapeHtml).join("<br>");
  const isCashOnDelivery = ["cod", "cashondelivery"].includes(
    String(order.paymentMethod || "").toLowerCase().replace(/[^a-z]/g, ""),
  );
  const paymentLabel = isCashOnDelivery ? "COD" : order.paymentStatus;
  const totalLabel = isCashOnDelivery ? "Total due" : "Total paid";
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Invoice ${escapeHtml(order.orderNumber)}</title>
    <style>body{font:15px Arial,sans-serif;max-width:760px;margin:40px auto;color:#292522}h1{color:#765637}
    table{border-collapse:collapse;width:100%;margin:24px 0}th,td{border-bottom:1px solid #ddd;padding:12px;text-align:left}
    .total{text-align:right;font-size:20px;font-weight:bold}.muted{color:#6d6660}</style>
    <h1>Raja Garments</h1><p class="muted">Invoice for order ${escapeHtml(order.orderNumber)}</p>
    <p>Order date: ${escapeHtml(new Date(order.createdAt).toLocaleDateString("en-IN"))}</p>
    <h2>Delivery details</h2><p>${delivery || "Manual order"}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead>
    <tbody>${lines}</tbody></table>${order.discount ? `<p>Discount: -₹${order.discount} (${escapeHtml(order.couponCode)})</p>` : ""}
    <p class="total">${totalLabel}: ₹${order.total}</p><p>Payment: ${escapeHtml(paymentLabel)}</p></html>`;
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.setHeader("Content-Disposition", `attachment; filename="${order.orderNumber}-invoice.html"`);
  response.send(html);
});

app.get("/api/storefront/catalog", async (request, response) => {
  const products = await getProducts();
  const railCategories = new Set(["Men", "Women", "Kids", "New Born"]);
  response.json({
    products: products.filter(isStorefrontProduct),
    hangerProducts: products
      .filter((product) => railCategories.has(product.category) && (product.images?.front || product.image))
      .map(({ id, name, category, image, images, hangerAsset }) => ({
        id,
        name,
        category,
        image,
        images,
        hangerAsset,
      })),
    categories: (await getCategories()).map((category) => category.name),
  });
});
app.get("/api/storefront/carousel", async (request, response) => response.json((await (getCarouselSlides()))));
app.get("/api/storefront/ai-hanger/media", async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.json({ media: await getAiHangerMedia() });
});
app.get("/api/storefront/products/:id/reviews", async (request, response) =>
  response.json((await (getPublicProductReviews(request.params.id)))));
app.get("/robots.txt", (request, response) => {
  response.setHeader("Cache-Control", "public, max-age=3600");
  response.type("text/plain").send(`User-agent: *\nAllow: /\nSitemap: ${appOrigin}/sitemap.xml\n`);
});
app.get("/sitemap.xml", async (request, response, next) => {
  try {
    const products = (await getProducts()).filter(isStorefrontProduct);
    const categories = [...new Set(products
      .map((product) => typeof product.category === "string" ? product.category.trim() : "")
      .filter(Boolean))]
      .sort((left, right) => left.localeCompare(right));
    const locations = [
      `${appOrigin}/`,
      `${appOrigin}/products`,
      ...categories.map((category) =>
        `${appOrigin}/products?category=${encodeURIComponent(category)}`,
      ),
      ...products
        .filter((product) => Number.isSafeInteger(Number(product.id)) && Number(product.id) > 0)
        .map((product) => `${appOrigin}/products/${Number(product.id)}`),
    ];
    const escapeXml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&apos;",
    }[character]));
    const entries = locations.map((location) => `  <url><loc>${escapeXml(location)}</loc></url>`).join("\n");
    response.setHeader("Content-Type", "application/xml; charset=utf-8");
    response.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>`);
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/bootstrap", requireOwner, async (request, response) => {
  response.json({ complete: (await (db.prepare("SELECT COUNT(*) AS count FROM products").get())).count > 0 });
});
app.post("/api/admin/bootstrap", requireOwner, async (request, response) => {
  const catalog = (await (seedCatalog({
    products: request.body?.products,
    categories: request.body?.categories,
    hangerProducts: request.body?.hangerProducts,
  })));
  const carousel = await (await (seedCarouselSlides(request.body?.carousel)));
  response.json({
    ...catalog,
    categories: catalog.categories.map((category) => category.name),
    carousel,
    summary: (await (getDashboardSummary())),
    orders: (await (getOrders())),
    customers: (await (getCustomers())),
  });
});

app.get("/api/admin/products", requireOwner, async (request, response) => response.json((await (getProducts()))));
app.post("/api/admin/products/images", requireOwner, upload.single("image"), async (request, response, next) => {
  try {
    if (!request.file) return response.status(400).json({ error: "Choose a product image to upload." });
    return response.status(201).json(await uploadAdminProductImage(request.file));
  } catch (error) {
    return next(error);
  }
});
app.post("/api/admin/products", requireOwner, async (request, response, next) => {
  try {
    return response.status(201).json(await saveProduct({ ...request.body, id: undefined }));
  } catch (error) {
    return next(error);
  }
});
app.put("/api/admin/products/:id", requireOwner, async (request, response, next) => {
  try {
    return response.json(await saveProduct({ ...request.body, id: Number(request.params.id) }));
  } catch (error) {
    return next(error);
  }
});
app.post("/api/admin/products/media", requireOwner, upload.single("media"), async (request, response, next) => {
  try {
    if (!request.file) return response.status(400).json({ error: "Choose a product image or video to upload." });
    return response.status(201).json(await uploadAdminProductMedia(request.file));
  } catch (error) {
    return next(error);
  }
});
app.post("/api/admin/ai-hanger/media", requireOwner, hangerUpload.array("media", 10), async (request, response, next) => {
  try {
    return response.status(201).json(await uploadAdminAiHangerMedia(request.files || []));
  } catch (error) {
    return next(error);
  }
});
app.put("/api/admin/ai-hanger/media/order", requireOwner, async (request, response, next) => {
  try {
    return response.json(await reorderAdminAiHangerMedia(request.body?.ids));
  } catch (error) {
    return next(error);
  }
});
app.put("/api/admin/ai-hanger/media/:id", requireOwner, hangerUpload.single("media"), async (request, response, next) => {
  try {
    return response.json(await uploadAdminAiHangerMedia(
      request.file ? [request.file] : [],
      request.params.id,
    ));
  } catch (error) {
    return next(error);
  }
});
app.delete("/api/admin/ai-hanger/media/:id", requireOwner, async (request, response, next) => {
  try {
    return response.json(await deleteAdminAiHangerMedia(request.params.id));
  } catch (error) {
    return next(error);
  }
});
app.put("/api/admin/products", requireOwner, async (request, response) => {
  response.json((await (replaceProducts(request.body?.products))));
});
app.get("/api/admin/categories", requireOwner, async (request, response) => response.json((await (getCategories())).map((category) => category.name)));
app.put("/api/admin/categories", requireOwner, async (request, response) => {
  response.json((await (replaceCategories(request.body?.categories))).map((category) => category.name));
});
app.get("/api/admin/orders", requireOwner, async (request, response) => response.json((await (getOrders()))));
app.put("/api/admin/orders", requireOwner, async (request, response) => {
  response.json((await (replaceOrders(request.body?.orders))));
});
app.get("/api/admin/customers", requireOwner, async (request, response) => response.json((await (getCustomers()))));
app.get("/api/admin/summary", requireOwner, async (request, response) => response.json((await (getDashboardSummary()))));
app.get("/api/admin/customer-requests", requireOwner, async (request, response) =>
  response.json((await (getAdminCustomerRequests()))));
app.put("/api/admin/customer-requests/:id", requireOwner, async (request, response) =>
  response.json((await (updateAdminCustomerRequest(Number(request.params.id), request.body?.status, request.body?.adminNote)))));
app.get("/api/admin/support-tickets", requireOwner, async (request, response) =>
  response.json((await (getAdminSupportTickets()))));
app.get("/api/admin/customer-reviews", requireOwner, async (request, response) =>
  response.json((await (getAdminCustomerReviews()))));
app.put("/api/admin/customer-reviews/:id", requireOwner, async (request, response) =>
  response.json((await (updateAdminCustomerReview(Number(request.params.id), request.body?.status)))));
app.put("/api/admin/support-tickets/:id", requireOwner, async (request, response) =>
  response.json((await (updateAdminSupportTicket(Number(request.params.id), request.body?.status, request.body?.adminReply)))));
app.get("/api/admin/coupons", requireOwner, async (request, response) => response.json((await (getAdminCoupons()))));
app.post("/api/admin/coupons", requireOwner, async (request, response) =>
  response.status(201).json((await (saveAdminCoupon(request.body)))));
app.put("/api/admin/coupons/:id", requireOwner, async (request, response) =>
  response.json((await (saveAdminCoupon(request.body, Number(request.params.id))))));
app.delete("/api/admin/coupons/:id", requireOwner, async (request, response) => {
  (await (deleteAdminCoupon(Number(request.params.id))));
  response.status(204).end();
});
app.get("/api/admin/carousel", requireOwner, async (request, response) => response.json((await (getCarouselSlides()))));
app.put("/api/admin/carousel", requireOwner, upload.array("images", 8), async (request, response) => {
  let slides;
  try {
    slides = JSON.parse(request.body?.slides || "");
  } catch (error) {
    return response.status(400).json({ error: "Carousel slide data is invalid." });
  }
  response.json(await (await (replaceCarouselSlides(slides, request.files || []))));
});

app.get("/uploads/carousel/:fileName", async (request, response, next) => {
  const { fileName } = request.params;
  if (!/^[a-f0-9-]{36}\.(jpg|png|webp|gif|avif)$/i.test(fileName)) {
    return response.status(404).json({ error: "Carousel image not found." });
  }
  try {
    const image = await readCarouselImage(fileName);
    response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    response.setHeader("X-Content-Type-Options", "nosniff");
    return response.type(image.contentType).send(image.buffer);
  } catch (error) {
    return next(error);
  }
});

app.get("/uploads/products/:fileName", async (request, response, next) => {
  const { fileName } = request.params;
  if (!/^[a-f0-9-]{36}(?:-(?:320|640|960|1280|1600))?\.(jpg|png|webp|avif|gif|mp4|webm)$/i.test(fileName)) {
    return response.status(404).json({ error: "Product media not found." });
  }
  try {
    const image = await readProductImage(fileName);
    response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    response.setHeader("X-Content-Type-Options", "nosniff");
    return response.type(image.contentType).send(image.buffer);
  } catch (error) {
    return next(error);
  }
});

if (!usesRemoteStorage) {
  const uploadsDirectory = resolve(serverDirectory, process.env.UPLOADS_PATH || "./uploads");
  await mkdir(uploadsDirectory, { recursive: true });
  app.use("/uploads", express.static(uploadsDirectory, {
    dotfiles: "deny",
    immutable: true,
    maxAge: "1y",
    fallthrough: false,
  }));
}

app.use((error, request, response, next) => {
  if (response.headersSent) return next(error);
  if (error instanceof multer.MulterError) {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return response.status(status).json({
      error: error.code === "LIMIT_FILE_SIZE"
        ? "Uploaded media exceeds the allowed file size."
        : "Media upload exceeds the allowed file or field limit.",
    });
  }
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return response.status(400).json({ error: "Request body must contain valid JSON." });
  }
  console.error("API request failed.", error);
  return response.status(error.statusCode || (error.code === "NOT_FOUND" ? 404 : 400))
    .json({ error: error.message || "The request could not be completed." });
});

createLoginRateLimitCleanup();
const server = app.listen(port, () => {
  console.log(`Raja Garments API listening on http://127.0.0.1:${port}`);
});

function shutdown() {
  server.close(async () => {
    try {
      await db.close();
    } catch (error) {
      console.error("Could not close the database cleanly.", error);
      process.exitCode = 1;
    }
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
