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
      const inserted = db.prepare(`
        INSERT INTO razorpay_webhook_events(event_id, event_type)
        VALUES (?, ?)
        ON CONFLICT(event_id) DO NOTHING
      `).run(eventId, String(event.event || "unknown").slice(0, 100));
      if (!inserted.changes) return response.status(200).json({ received: true, duplicate: true });
    }
    try {
      await handleRazorpayWebhook(event);
    } catch (error) {
      if (eventId && eventId.length <= 100) {
        db.prepare("DELETE FROM razorpay_webhook_events WHERE event_id = ?").run(eventId);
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
app.get("/api/auth/csrf", (request, response, next) => issueCsrfToken(request, response, secureCookies, next));
app.get("/api/auth/me", getCurrentOwner);
app.post("/api/auth/login", (request, response) => loginOwner(request, response, secureCookies));
app.post("/api/auth/logout", requireOwner, (request, response) => logoutOwner(request, response, secureCookies));
app.get("/api/auth/customer/me", getCurrentCustomer);
app.post("/api/auth/customer/signup", (request, response, next) => signupCustomer(request, response, secureCookies, next));
app.post("/api/auth/customer/login", (request, response) => loginCustomer(request, response, secureCookies));
app.post("/api/auth/customer/logout", requireCustomer, (request, response) => logoutCustomer(request, response, secureCookies));
app.get("/api/customer/account", requireCustomer, (request, response) =>
  response.json(getCustomerAccountData(request.session.customer_id)));
app.put("/api/customer/profile", requireCustomer, async (request, response, next) => {
  try {
    return response.json({ customer: await updateCustomerProfile(request.session.customer_id, request.body || {}) });
  } catch (error) {
    return next(error);
  }
});
app.post("/api/customer/avatar", requireCustomer, upload.single("avatar"), async (request, response, next) => {
  try {
    if (!request.file) return response.status(400).json({ error: "Choose a profile photo to upload." });
    return response.json({ customer: await updateCustomerAvatar(request.session.customer_id, request.file) });
  } catch (error) {
    return next(error);
  }
});
app.delete("/api/customer/avatar", requireCustomer, async (request, response, next) => {
  try {
    return response.json({ customer: await deleteCustomerAvatar(request.session.customer_id) });
  } catch (error) {
    return next(error);
  }
});
app.get("/api/customer/avatar", requireCustomer, async (request, response, next) => {
  try {
    const image = await readCustomerAvatar(request.session.customer_id);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    return response.type(image.contentType).send(image.buffer);
  } catch (error) {
    return next(error);
  }
});
app.put("/api/customer/password", requireCustomer, async (request, response, next) => {
  try {
    await changeCustomerPassword(
      request.session.customer_id,
      request.body?.currentPassword,
      request.body?.newPassword,
    );
    db.prepare("DELETE FROM sessions WHERE customer_id = ? AND session_hash <> ?")
      .run(request.session.customer_id, request.session.session_hash);
    return response.json({ updated: true });
  } catch (error) {
    return next(error);
  }
});
app.get("/api/customer/addresses", requireCustomer, (request, response) =>
  response.json(getCustomerAccountData(request.session.customer_id).addresses));
app.post("/api/customer/addresses", requireCustomer, (request, response) =>
  response.status(201).json(saveCustomerAddress(request.session.customer_id, request.body)));
app.put("/api/customer/addresses/:id", requireCustomer, (request, response) =>
  response.json(saveCustomerAddress(request.session.customer_id, request.body, Number(request.params.id))));
app.delete("/api/customer/addresses/:id", requireCustomer, (request, response) => {
  deleteCustomerAddress(request.session.customer_id, Number(request.params.id));
  response.status(204).end();
});
app.put("/api/customer/wishlist", requireCustomer, (request, response) =>
  response.json({ productIds: setCustomerWishlist(request.session.customer_id, request.body?.productIds) }));
app.post("/api/customer/recently-viewed", requireCustomer, (request, response) => {
  addRecentlyViewedProduct(request.session.customer_id, request.body?.productId);
  response.status(204).end();
});
app.post("/api/customer/notifications/:id/read", requireCustomer, (request, response) => {
  markCustomerNotificationRead(request.session.customer_id, Number(request.params.id));
  response.status(204).end();
});
app.post("/api/customer/requests", requireCustomer, (request, response) =>
  response.status(201).json(createCustomerRequest(request.session.customer_id, request.body)));
app.post("/api/customer/support-tickets", requireCustomer, (request, response) =>
  response.status(201).json(createCustomerTicket(request.session.customer_id, request.body)));
app.post("/api/customer/reviews", requireCustomer, (request, response) =>
  response.status(201).json(submitCustomerReview(request.session.customer_id, request.body)));
app.post("/api/customer/checkout/orders", requireCustomer, async (request, response, next) => {
  try {
    return response.status(201).json(await createCustomerCheckout(request.session.customer_id, request.body));
  } catch (error) {
    return next(error);
  }
});
app.post("/api/customer/checkout/verify", requireCustomer, async (request, response, next) => {
  try {
    const orderNumber = await verifyCustomerCheckout(request.session.customer_id, request.body);
    return response.json({ order: getCustomerOrder(request.session.customer_id, orderNumber) });
  } catch (error) {
    return next(error);
  }
});
app.post("/api/customer/orders/:orderNumber/cancel", requireCustomer, async (request, response, next) => {
  try {
    const order = await cancelAndRefundCustomerOrder(request.session.customer_id, request.params.orderNumber);
    return response.json({ order });
  } catch (error) {
    return next(error);
  }
});
app.get("/api/customer/orders/:orderNumber/invoice", requireCustomer, (request, response) => {
  const order = getCustomerOrder(request.session.customer_id, request.params.orderNumber);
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
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Invoice ${escapeHtml(order.orderNumber)}</title>
    <style>body{font:15px Arial,sans-serif;max-width:760px;margin:40px auto;color:#292522}h1{color:#765637}
    table{border-collapse:collapse;width:100%;margin:24px 0}th,td{border-bottom:1px solid #ddd;padding:12px;text-align:left}
    .total{text-align:right;font-size:20px;font-weight:bold}.muted{color:#6d6660}</style>
    <h1>Raja Garments</h1><p class="muted">Invoice for order ${escapeHtml(order.orderNumber)}</p>
    <p>Order date: ${escapeHtml(new Date(order.createdAt).toLocaleDateString("en-IN"))}</p>
    <h2>Delivery details</h2><p>${delivery || "Manual order"}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead>
    <tbody>${lines}</tbody></table>${order.discount ? `<p>Discount: -₹${order.discount} (${escapeHtml(order.couponCode)})</p>` : ""}
    <p class="total">Total paid: ₹${order.total}</p><p>Payment status: ${escapeHtml(order.paymentStatus)}</p></html>`;
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.setHeader("Content-Disposition", `attachment; filename="${order.orderNumber}-invoice.html"`);
  response.send(html);
});

app.get("/api/storefront/catalog", (request, response) => {
  response.json({ products: getProducts(), categories: getCategories().map((category) => category.name) });
});
app.get("/api/storefront/carousel", (request, response) => response.json(getCarouselSlides()));
app.get("/api/storefront/products/:id/reviews", (request, response) =>
  response.json(getPublicProductReviews(request.params.id)));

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
app.get("/api/admin/customer-requests", requireOwner, (request, response) =>
  response.json(getAdminCustomerRequests()));
app.put("/api/admin/customer-requests/:id", requireOwner, (request, response) =>
  response.json(updateAdminCustomerRequest(Number(request.params.id), request.body?.status, request.body?.adminNote)));
app.get("/api/admin/support-tickets", requireOwner, (request, response) =>
  response.json(getAdminSupportTickets()));
app.get("/api/admin/customer-reviews", requireOwner, (request, response) =>
  response.json(getAdminCustomerReviews()));
app.put("/api/admin/customer-reviews/:id", requireOwner, (request, response) =>
  response.json(updateAdminCustomerReview(Number(request.params.id), request.body?.status)));
app.put("/api/admin/support-tickets/:id", requireOwner, (request, response) =>
  response.json(updateAdminSupportTicket(Number(request.params.id), request.body?.status, request.body?.adminReply)));
app.get("/api/admin/coupons", requireOwner, (request, response) => response.json(getAdminCoupons()));
app.post("/api/admin/coupons", requireOwner, (request, response) =>
  response.status(201).json(saveAdminCoupon(request.body)));
app.put("/api/admin/coupons/:id", requireOwner, (request, response) =>
  response.json(saveAdminCoupon(request.body, Number(request.params.id))));
app.delete("/api/admin/coupons/:id", requireOwner, (request, response) => {
  deleteAdminCoupon(Number(request.params.id));
  response.status(204).end();
});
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
  return response.status(error.statusCode || (error.code === "NOT_FOUND" ? 404 : 400))
    .json({ error: error.message || "The request could not be completed." });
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
