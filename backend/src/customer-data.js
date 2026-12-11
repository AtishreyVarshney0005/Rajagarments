import { db, withTransaction } from "./db.js";
import { getProducts } from "./catalog.js";

function invalid(message) {
  const error = new Error(message);
  error.code = "INVALID_CUSTOMER_DATA";
  return error;
}

function text(value, label, maxLength, required = false) {
  const result = typeof value === "string" ? value.trim() : "";
  if (required && !result) throw invalid(`${label} is required.`);
  if (result.length > maxLength) throw invalid(`${label} must be ${maxLength} characters or fewer.`);
  return result;
}

function customerId(value) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw invalid("Customer session is invalid. Sign in again.");
  return id;
}

function addressRow(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2,
    city: row.city,
    state: row.state,
    postalCode: row.postal_code,
    country: row.country,
    isDefault: Boolean(row.is_default),
  };
}

export async function addCustomerNotification(id, category, title, message) {
  (await (db.prepare(`
    INSERT INTO customer_notifications(customer_id, category, title, message)
    VALUES (?, ?, ?, ?)
  `).run(customerId(id), text(category, "Category", 40, true),
    text(title, "Title", 120, true), text(message, "Message", 500, true))));
}

export async function getCustomerAddresses(id) {
  return (await (db.prepare(`
    SELECT * FROM customer_addresses
    WHERE customer_id = ?
    ORDER BY is_default DESC, created_at DESC, id DESC
  `).all(customerId(id)))).map(addressRow);
}

function validateAddress(input) {
  const address = {
    fullName: text(input?.fullName, "Recipient name", 120, true),
    phone: text(input?.phone, "Phone number", 40, true),
    addressLine1: text(input?.addressLine1, "Address", 200, true),
    addressLine2: text(input?.addressLine2, "Address line 2", 200),
    city: text(input?.city, "City", 100, true),
    state: text(input?.state, "State", 100, true),
    postalCode: text(input?.postalCode, "Postal code", 20, true),
    country: text(input?.country || "India", "Country", 100, true),
    isDefault: Boolean(input?.isDefault),
  };
  if (!/^[+()\d\s-]{7,40}$/.test(address.phone)) throw invalid("Enter a valid phone number.");
  if (!/^[A-Za-z0-9\s-]{3,20}$/.test(address.postalCode)) throw invalid("Enter a valid postal code.");
  return address;
}

export async function saveCustomerAddress(id, input, addressId = null) {
  const ownerId = customerId(id);
  const address = validateAddress(input);
  return (await (withTransaction(async () => {
    if (addressId !== null) {
      const current = (await (db.prepare("SELECT id FROM customer_addresses WHERE id = ? AND customer_id = ?")
        .get(addressId, ownerId)));
      if (!current) {
        const error = new Error("Address not found.");
        error.code = "NOT_FOUND";
        throw error;
      }
    }
    if (address.isDefault) {
      (await (db.prepare("UPDATE customer_addresses SET is_default = 0 WHERE customer_id = ?").run(ownerId)));
    }
    if (addressId === null) {
      const result = (await (db.prepare(`
        INSERT INTO customer_addresses(
          customer_id, full_name, phone, address_line1, address_line2, city, state,
          postal_code, country, is_default
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(ownerId, address.fullName, address.phone, address.addressLine1,
        address.addressLine2, address.city, address.state, address.postalCode,
        address.country, address.isDefault ? 1 : 0)));
      addressId = Number(result.lastInsertRowid);
    } else {
      (await (db.prepare(`
        UPDATE customer_addresses SET
          full_name = ?, phone = ?, address_line1 = ?, address_line2 = ?,
          city = ?, state = ?, postal_code = ?, country = ?, is_default = ?,
          updated_at = datetime('now')
        WHERE id = ? AND customer_id = ?
      `).run(address.fullName, address.phone, address.addressLine1,
        address.addressLine2, address.city, address.state, address.postalCode,
        address.country, address.isDefault ? 1 : 0, addressId, ownerId)));
    }
    if ((await (db.prepare("SELECT COUNT(*) AS count FROM customer_addresses WHERE customer_id = ?").get(ownerId))).count === 1) {
      (await (db.prepare("UPDATE customer_addresses SET is_default = 1 WHERE id = ?").run(addressId)));
    }
    return addressRow((await (db.prepare("SELECT * FROM customer_addresses WHERE id = ? AND customer_id = ?")
      .get(addressId, ownerId))));
  })));
}

export async function deleteCustomerAddress(id, addressId) {
  const ownerId = customerId(id);
  const removed = (await (db.prepare("DELETE FROM customer_addresses WHERE id = ? AND customer_id = ?")
    .run(addressId, ownerId)));
  if (!removed.changes) {
    const error = new Error("Address not found.");
    error.code = "NOT_FOUND";
    throw error;
  }
  const remaining = (await (db.prepare("SELECT id FROM customer_addresses WHERE customer_id = ? ORDER BY id LIMIT 1")
    .get(ownerId)));
  if (remaining) (await (db.prepare("UPDATE customer_addresses SET is_default = 1 WHERE id = ?").run(remaining.id)));
}

export async function setCustomerWishlist(id, productIds) {
  const ownerId = customerId(id);
  if (!Array.isArray(productIds) || productIds.length > 500) {
    throw invalid("Wishlist must contain no more than 500 products.");
  }
  const uniqueIds = [...new Set(productIds.map(Number))];
  if (uniqueIds.some((productId) => !Number.isSafeInteger(productId) || productId < 1)) {
    throw invalid("Wishlist contains an invalid product.");
  }
  const existing = new Set((await (db.prepare("SELECT id FROM products").all())).map((row) => row.id));
  if (uniqueIds.some((productId) => !existing.has(productId))) throw invalid("A wishlist product no longer exists.");
  (await (withTransaction(async () => {
    (await (db.prepare("DELETE FROM customer_wishlist WHERE customer_id = ?").run(ownerId)));
    const insert = db.prepare("INSERT INTO customer_wishlist(customer_id, product_id) VALUES (?, ?)");
    for (const productId of uniqueIds) await insert.run(ownerId, productId);
  })));
  return uniqueIds;
}

export async function getCustomerWishlist(id) {
  const ids = (await (db.prepare(`
    SELECT product_id FROM customer_wishlist WHERE customer_id = ? ORDER BY created_at DESC
  `).all(customerId(id)))).map((row) => row.product_id);
  const products = new Map((await (getProducts())).map((product) => [product.id, product]));
  return ids.map((productId) => products.get(productId)).filter(Boolean);
}

export async function addRecentlyViewedProduct(id, productId) {
  const ownerId = customerId(id);
  const normalizedProductId = Number(productId);
  if (!Number.isSafeInteger(normalizedProductId) || normalizedProductId < 1 ||
      !(await (db.prepare("SELECT 1 FROM products WHERE id = ?").get(normalizedProductId)))) {
    throw invalid("Product not found.");
  }
  (await (withTransaction(async () => {
    (await (db.prepare(`
      INSERT INTO customer_recently_viewed(customer_id, product_id, viewed_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(customer_id, product_id) DO UPDATE SET viewed_at = datetime('now')
    `).run(ownerId, normalizedProductId)));
    (await (db.prepare(`
      DELETE FROM customer_recently_viewed
      WHERE customer_id = ? AND product_id NOT IN (
        SELECT product_id FROM customer_recently_viewed
        WHERE customer_id = ? ORDER BY viewed_at DESC LIMIT 20
      )
    `).run(ownerId, ownerId)));
  })));
}

async function orderRows(id) {
  return (await (db.prepare(`
    SELECT orders.*, order_items.product_id, order_items.product_name,
      order_items.quantity, order_items.unit_price, order_items.size, order_items.color
    FROM orders
    LEFT JOIN order_items ON order_items.order_id = orders.id
    WHERE orders.customer_id = ?
    ORDER BY orders.created_at DESC, orders.id DESC
  `).all(customerId(id))));
}

export async function getCustomerOrders(id) {
  const grouped = new Map();
  for (const row of (await (orderRows(id)))) {
    let order = grouped.get(row.id);
    if (!order) {
      let shippingAddress = {};
      try {
        shippingAddress = JSON.parse(row.shipping_address_json || "{}");
      } catch (error) {
        shippingAddress = {};
      }
      order = {
        id: row.id,
        orderNumber: row.order_number,
        customerName: row.customer_name,
        paymentMethod: row.payment_method,
        paymentStatus: row.payment_status,
        orderStatus: row.order_status,
        expectedDeliveryDate: row.expected_delivery_date || "",
        total: row.total,
        discount: row.discount || 0,
        couponCode: row.coupon_code || "",
        shippingAddress,
        createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
        items: [],
      };
      grouped.set(row.id, order);
    }
    if (row.product_id !== null) {
      order.items.push({
        productId: row.product_id,
        productName: row.product_name,
        quantity: row.quantity,
        unitPrice: row.unit_price,
        size: row.size || "",
        color: row.color || "",
      });
    }
  }
  return [...grouped.values()];
}

export async function getCustomerOrder(id, orderNumber) {
  const number = text(orderNumber, "Order number", 40, true);
  const order = (await (getCustomerOrders(id))).find((item) => item.orderNumber === number);
  if (!order) {
    const error = new Error("Order not found.");
    error.code = "NOT_FOUND";
    throw error;
  }
  return order;
}

export async function cancelCustomerOrder(id, orderNumber) {
  const ownerId = customerId(id);
  const order = (await (db.prepare(`
    SELECT id, order_number, order_status, payment_status, gateway_payment_id
    FROM orders WHERE order_number = ? AND customer_id = ?
  `).get(text(orderNumber, "Order number", 40, true), ownerId)));
  if (!order) {
    const error = new Error("Order not found.");
    error.code = "NOT_FOUND";
    throw error;
  }
  if (!["New", "Processing"].includes(order.order_status)) {
    const error = new Error("Only new or processing orders can be cancelled.");
    error.code = "ORDER_NOT_CANCELLABLE";
    throw error;
  }
  if (order.payment_status === "Paid") {
    const error = new Error(order.gateway_payment_id
      ? "A gateway refund must be completed before cancelling this paid order."
      : "This order was paid manually. Contact support to request a cancellation and refund.");
    error.code = "REFUND_REQUIRED";
    throw error;
  }
  (await (db.prepare(`
    UPDATE orders SET order_status = 'Cancelled', updated_at = datetime('now') WHERE id = ?
  `).run(order.id)));
  (await (addCustomerNotification(ownerId, "order", "Order cancelled", `Order ${order.order_number} was cancelled.`)));
  return (await (getCustomerOrder(ownerId, order.order_number)));
}

export async function createCustomerRequest(id, { orderNumber, type, reason }) {
  const ownerId = customerId(id);
  const normalizedOrderNumber = text(orderNumber, "Order number", 40, true);
  const normalizedType = type === "exchange" ? "exchange" : type === "return" ? "return" : "";
  const normalizedReason = text(reason, "Reason", 1000, true);
  if (!normalizedType) throw invalid("Choose a return or exchange.");
  const order = (await (db.prepare(`
    SELECT id, order_number, order_status FROM orders
    WHERE order_number = ? AND customer_id = ?
  `).get(normalizedOrderNumber, ownerId)));
  if (!order) {
    const error = new Error("Order not found.");
    error.code = "NOT_FOUND";
    throw error;
  }
  if (order.order_status !== "Delivered") throw invalid("Returns and exchanges can be requested after delivery.");
  const duplicate = (await (db.prepare(`
    SELECT id FROM customer_requests
    WHERE customer_id = ? AND order_number = ? AND status NOT IN ('Rejected', 'Completed')
  `).get(ownerId, order.order_number)));
  if (duplicate) throw invalid("There is already an open return or exchange request for this order.");
  const result = (await (db.prepare(`
    INSERT INTO customer_requests(customer_id, order_number, request_type, reason)
    VALUES (?, ?, ?, ?)
  `).run(ownerId, order.order_number, normalizedType, normalizedReason)));
  (await (addCustomerNotification(ownerId, "service", "Request received",
    `Your ${normalizedType} request for ${order.order_number} has been received.`)));
  return (await (db.prepare("SELECT id, order_number AS orderNumber, request_type AS type, reason, status, admin_note AS adminNote, created_at AS createdAt FROM customer_requests WHERE id = ?")
    .get(Number(result.lastInsertRowid))));
}

export async function createCustomerTicket(id, { subject, message }) {
  const ownerId = customerId(id);
  const normalizedSubject = text(subject, "Subject", 120, true);
  const normalizedMessage = text(message, "Message", 3000, true);
  const result = (await (db.prepare(`
    INSERT INTO customer_support_tickets(customer_id, subject, message)
    VALUES (?, ?, ?)
  `).run(ownerId, normalizedSubject, normalizedMessage)));
  return (await (db.prepare(`
    SELECT id, subject, message, status, admin_reply AS adminReply, created_at AS createdAt
    FROM customer_support_tickets WHERE id = ?
  `).get(Number(result.lastInsertRowid))));
}

export async function markCustomerNotificationRead(id, notificationId) {
  const result = (await (db.prepare(`
    UPDATE customer_notifications SET read_at = datetime('now')
    WHERE id = ? AND customer_id = ? AND read_at IS NULL
  `).run(notificationId, customerId(id))));
  if (!result.changes) {
    const existing = (await (db.prepare("SELECT id FROM customer_notifications WHERE id = ? AND customer_id = ?")
      .get(notificationId, customerId(id))));
    if (!existing) {
      const error = new Error("Notification not found.");
      error.code = "NOT_FOUND";
      throw error;
    }
  }
}

export async function submitCustomerReview(id, { productId, orderNumber, rating, review }) {
  const ownerId = customerId(id);
  const normalizedProductId = Number(productId);
  const normalizedRating = Number(rating);
  const normalizedOrderNumber = text(orderNumber, "Order number", 40, true);
  const normalizedReview = text(review, "Review", 2000, true);
  if (!Number.isSafeInteger(normalizedProductId) || normalizedProductId < 1 ||
      !Number.isInteger(normalizedRating) || normalizedRating < 1 || normalizedRating > 5) {
    throw invalid("Choose a product and a rating from 1 to 5.");
  }
  const purchased = (await (db.prepare(`
    SELECT 1 FROM orders
    JOIN order_items ON order_items.order_id = orders.id
    WHERE orders.customer_id = ? AND orders.order_number = ?
      AND orders.order_status = 'Delivered' AND order_items.product_id = ?
  `).get(ownerId, normalizedOrderNumber, normalizedProductId)));
  if (!purchased) throw invalid("Reviews are available only for products in delivered orders.");
  try {
    const result = (await (db.prepare(`
      INSERT INTO customer_reviews(customer_id, product_id, order_number, rating, review_text)
      VALUES (?, ?, ?, ?, ?)
    `).run(ownerId, normalizedProductId, normalizedOrderNumber, normalizedRating, normalizedReview)));
    return (await (db.prepare(`
      SELECT id, product_id AS productId, order_number AS orderNumber, rating,
        review_text AS review, status, created_at AS createdAt
      FROM customer_reviews WHERE id = ?
    `).get(Number(result.lastInsertRowid))));
  } catch (error) {
    if (error.message?.includes("UNIQUE constraint failed: customer_reviews.customer_id")) {
      throw invalid("You already reviewed this product for that order.");
    }
    throw error;
  }
}

export async function getPublicProductReviews(productId) {
  return (await (db.prepare(`
    SELECT customer_reviews.id, customer_reviews.rating, customer_reviews.review_text AS review,
      customer_reviews.created_at AS createdAt, customer_accounts.name AS customerName
    FROM customer_reviews
    JOIN customer_accounts ON customer_accounts.id = customer_reviews.customer_id
    WHERE customer_reviews.product_id = ? AND customer_reviews.status = 'Approved'
    ORDER BY customer_reviews.created_at DESC
  `).all(Number(productId)))).map((row) => ({
    ...row,
    createdAt: new Date(`${row.createdAt.replace(" ", "T")}Z`).toISOString(),
  }));
}

async function activeCoupons() {
  return (await (db.prepare(`
    SELECT code, description, discount_type AS discountType,
      discount_value AS discountValue, minimum_order AS minimumOrder,
      starts_at AS startsAt, expires_at AS expiresAt
    FROM coupons
    WHERE active = 1 AND (starts_at IS NULL OR starts_at <= datetime('now'))
      AND (expires_at IS NULL OR expires_at >= datetime('now'))
      AND (max_uses IS NULL OR uses_count < max_uses)
    ORDER BY expires_at IS NULL, expires_at
  `).all()));
}

function couponDate(value, isEndOfDay) {
  if (!value) return null;
  const date = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return `${date} ${isEndOfDay ? "23:59:59" : "00:00:00"}`;
  }
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) throw invalid("Coupon start or expiry date is invalid.");
  return parsed.toISOString().replace("T", " ").replace("Z", "");
}

export async function getCustomerAccountData(id) {
  const ownerId = customerId(id);
  const account = (await (db.prepare(`
    SELECT id, name, email, phone, date_of_birth, avatar_file_name, created_at, last_login_at
    FROM customer_accounts WHERE id = ?
  `).get(ownerId)));
  if (!account) {
    const error = new Error("Customer account not found.");
    error.code = "NOT_FOUND";
    throw error;
  }
  const orders = (await (getCustomerOrders(ownerId)));
  const wishlist = (await (getCustomerWishlist(ownerId)));
  const recentIds = (await (db.prepare(`
    SELECT product_id FROM customer_recently_viewed
    WHERE customer_id = ? ORDER BY viewed_at DESC LIMIT 20
  `).all(ownerId))).map((row) => row.product_id);
  const productsById = new Map((await (getProducts())).map((product) => [product.id, product]));
  const requests = (await (db.prepare(`
    SELECT id, order_number AS orderNumber, request_type AS type, reason, status,
      admin_note AS adminNote, created_at AS createdAt
    FROM customer_requests WHERE customer_id = ? ORDER BY created_at DESC
  `).all(ownerId)));
  const unreadNotificationCount = (await (db.prepare(`
    SELECT COUNT(*) AS count FROM customer_notifications
    WHERE customer_id = ? AND read_at IS NULL
  `).get(ownerId))).count;
  const tickets = (await (db.prepare(`
    SELECT id, subject, message, status, admin_reply AS adminReply, created_at AS createdAt
    FROM customer_support_tickets WHERE customer_id = ? ORDER BY created_at DESC
  `).all(ownerId)));
  const notifications = (await (db.prepare(`
    SELECT id, category, title, message, read_at AS readAt, created_at AS createdAt
    FROM customer_notifications WHERE customer_id = ? ORDER BY created_at DESC LIMIT 100
  `).all(ownerId)));
  const payments = (await (db.prepare(`
    SELECT orders.order_number AS orderNumber, orders.payment_method AS paymentMethod,
      CASE
        WHEN payment_transactions.status = 'refund_pending' THEN 'Refund pending'
        WHEN payment_transactions.status = 'refunded' THEN 'Refunded'
        ELSE orders.payment_status
      END AS status, orders.total AS amount,
      payment_transactions.provider, payment_transactions.provider_payment_id AS transactionId,
      COALESCE(payment_transactions.updated_at, orders.updated_at) AS updatedAt
    FROM orders
    LEFT JOIN payment_transactions ON payment_transactions.order_number = orders.order_number
    WHERE orders.customer_id = ?
    ORDER BY orders.created_at DESC
  `).all(ownerId)));
  const reviews = (await (db.prepare(`
    SELECT id, product_id AS productId, order_number AS orderNumber, rating,
      review_text AS review, status, created_at AS createdAt
    FROM customer_reviews WHERE customer_id = ? ORDER BY created_at DESC
  `).all(ownerId)));

  return {
    customer: {
      id: account.id,
      name: account.name,
      email: account.email,
      phone: account.phone || "",
      dateOfBirth: account.date_of_birth || "",
      avatarUrl: account.avatar_file_name ? "/api/customer/avatar" : "",
      createdAt: new Date(`${account.created_at.replace(" ", "T")}Z`).toISOString(),
      lastLoginAt: new Date(`${account.last_login_at.replace(" ", "T")}Z`).toISOString(),
    },
    addresses: (await (getCustomerAddresses(ownerId))),
    wishlist,
    recentlyViewed: recentIds.map((productId) => productsById.get(productId)).filter(Boolean),
    orders,
    payments,
    requests,
    tickets,
    notifications: notifications.map((row) => ({
      ...row,
      readAt: row.readAt ? new Date(`${row.readAt.replace(" ", "T")}Z`).toISOString() : null,
      createdAt: new Date(`${row.createdAt.replace(" ", "T")}Z`).toISOString(),
    })),
    coupons: (await (activeCoupons())),
    reviews,
    unreadNotificationCount,
  };
}

export async function getAdminCustomerRequests() {
  return (await (db.prepare(`
    SELECT customer_requests.id, customer_requests.customer_id AS customerId,
      customer_accounts.name AS customerName, customer_accounts.email AS customerEmail,
      customer_requests.order_number AS orderNumber, customer_requests.request_type AS type,
      customer_requests.reason, customer_requests.status,
      customer_requests.admin_note AS adminNote, customer_requests.created_at AS createdAt
    FROM customer_requests JOIN customer_accounts ON customer_accounts.id = customer_requests.customer_id
    ORDER BY customer_requests.created_at DESC
  `).all()));
}

export async function updateAdminCustomerRequest(requestId, status, adminNote) {
  const statuses = new Set(["Requested", "Approved", "Rejected", "In transit", "Completed"]);
  const note = text(adminNote, "Admin note", 1000);
  if (!statuses.has(status)) throw invalid("Invalid return or exchange status.");
  const request = (await (db.prepare("SELECT customer_id, order_number FROM customer_requests WHERE id = ?")
    .get(requestId)));
  if (!request) {
    const error = new Error("Return or exchange request not found.");
    error.code = "NOT_FOUND";
    throw error;
  }
  (await (db.prepare(`
    UPDATE customer_requests SET status = ?, admin_note = ?, updated_at = datetime('now') WHERE id = ?
  `).run(status, note, requestId)));
  (await (addCustomerNotification(request.customer_id, "service", "Return or exchange updated",
    `Your request for ${request.order_number} is now ${status.toLowerCase()}.`)));
  return (await (getAdminCustomerRequests())).find((item) => item.id === requestId);
}

export async function getAdminSupportTickets() {
  return (await (db.prepare(`
    SELECT customer_support_tickets.id, customer_support_tickets.customer_id AS customerId,
      customer_accounts.name AS customerName, customer_accounts.email AS customerEmail,
      customer_support_tickets.subject, customer_support_tickets.message,
      customer_support_tickets.status, customer_support_tickets.admin_reply AS adminReply,
      customer_support_tickets.created_at AS createdAt
    FROM customer_support_tickets
    JOIN customer_accounts ON customer_accounts.id = customer_support_tickets.customer_id
    ORDER BY customer_support_tickets.created_at DESC
  `).all()));
}

export async function getAdminCustomerReviews() {
  return (await (db.prepare(`
    SELECT customer_reviews.id, customer_reviews.customer_id AS customerId,
      customer_accounts.name AS customerName, customer_accounts.email AS customerEmail,
      products.name AS productName, customer_reviews.product_id AS productId,
      customer_reviews.order_number AS orderNumber, customer_reviews.rating,
      customer_reviews.review_text AS review, customer_reviews.status,
      customer_reviews.created_at AS createdAt
    FROM customer_reviews
    JOIN customer_accounts ON customer_accounts.id = customer_reviews.customer_id
    JOIN products ON products.id = customer_reviews.product_id
    ORDER BY customer_reviews.created_at DESC
  `).all()));
}

export async function updateAdminCustomerReview(reviewId, status) {
  const statuses = new Set(["Pending", "Approved", "Rejected"]);
  if (!statuses.has(status)) throw invalid("Invalid product review status.");
  const review = (await (db.prepare(`
    SELECT customer_id, product_id FROM customer_reviews WHERE id = ?
  `).get(reviewId)));
  if (!review) {
    const error = new Error("Product review not found.");
    error.code = "NOT_FOUND";
    throw error;
  }
  (await (db.prepare(`
    UPDATE customer_reviews SET status = ?, updated_at = datetime('now') WHERE id = ?
  `).run(status, reviewId)));
  (await (addCustomerNotification(review.customer_id, "review", "Review status updated",
    `Your review for product ${review.product_id} is now ${status.toLowerCase()}.`)));
  return (await (getAdminCustomerReviews())).find((item) => item.id === reviewId);
}

export async function updateAdminSupportTicket(ticketId, status, adminReply) {
  const statuses = new Set(["Open", "In progress", "Resolved", "Closed"]);
  const reply = text(adminReply, "Reply", 3000);
  if (!statuses.has(status)) throw invalid("Invalid support ticket status.");
  const ticket = (await (db.prepare("SELECT customer_id, subject FROM customer_support_tickets WHERE id = ?")
    .get(ticketId)));
  if (!ticket) {
    const error = new Error("Support ticket not found.");
    error.code = "NOT_FOUND";
    throw error;
  }
  (await (db.prepare(`
    UPDATE customer_support_tickets
    SET status = ?, admin_reply = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(status, reply, ticketId)));
  (await (addCustomerNotification(ticket.customer_id, "support", "Support ticket updated",
    `Your ticket “${ticket.subject}” is now ${status.toLowerCase()}.`)));
  return (await (getAdminSupportTickets())).find((item) => item.id === ticketId);
}

export async function getAdminCoupons() {
  return (await (db.prepare(`
    SELECT id, code, description, discount_type AS discountType,
      discount_value AS discountValue, minimum_order AS minimumOrder, starts_at AS startsAt,
      expires_at AS expiresAt, max_uses AS maxUses, uses_count AS usesCount, active
    FROM coupons ORDER BY created_at DESC
  `).all())).map((coupon) => ({ ...coupon, active: Boolean(coupon.active) }));
}

export async function saveAdminCoupon(input, couponId = null) {
  const code = text(input?.code, "Coupon code", 32, true).toUpperCase();
  const description = text(input?.description, "Description", 200, true);
  const discountType = input?.discountType === "percent" || input?.discountType === "fixed"
    ? input.discountType
    : "";
  const discountValue = Number(input?.discountValue);
  const minimumOrder = Number(input?.minimumOrder || 0);
  const maxUses = input?.maxUses === "" || input?.maxUses === null || input?.maxUses === undefined
    ? null
    : Number(input.maxUses);
  const startsAt = couponDate(input?.startsAt, false);
  const expiresAt = couponDate(input?.expiresAt, true);
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) throw invalid("Coupon code must use 3-32 letters, numbers, hyphens, or underscores.");
  if (!discountType || !Number.isSafeInteger(discountValue) || discountValue < 1 ||
      (discountType === "percent" && discountValue > 100)) {
    throw invalid("Enter a valid discount type and value.");
  }
  if (!Number.isSafeInteger(minimumOrder) || minimumOrder < 0 ||
      (maxUses !== null && (!Number.isSafeInteger(maxUses) || maxUses < 1))) {
    throw invalid("Enter valid minimum-order and usage limits.");
  }
  if (startsAt && expiresAt && startsAt > expiresAt) throw invalid("Coupon start must be before its expiry.");
  try {
    if (couponId === null) {
      const result = (await (db.prepare(`
        INSERT INTO coupons(code, description, discount_type, discount_value, minimum_order,
          starts_at, expires_at, max_uses, active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(code, description, discountType, discountValue, minimumOrder,
        startsAt, expiresAt, maxUses, input?.active === false ? 0 : 1)));
      return (await (getAdminCoupons())).find((coupon) => coupon.id === Number(result.lastInsertRowid));
    }
    const result = (await (db.prepare(`
      UPDATE coupons SET code = ?, description = ?, discount_type = ?, discount_value = ?,
        minimum_order = ?, starts_at = ?, expires_at = ?, max_uses = ?,
        active = ?, updated_at = datetime('now') WHERE id = ?
    `).run(code, description, discountType, discountValue, minimumOrder,
      startsAt, expiresAt, maxUses, input?.active === false ? 0 : 1, couponId)));
    if (!result.changes) {
      const error = new Error("Coupon not found.");
      error.code = "NOT_FOUND";
      throw error;
    }
    return (await (getAdminCoupons())).find((coupon) => coupon.id === couponId);
  } catch (error) {
    if (error.message?.includes("UNIQUE constraint failed: coupons.code")) {
      throw invalid("A coupon with this code already exists.");
    }
    throw error;
  }
}

export async function deleteAdminCoupon(couponId) {
  const result = (await (db.prepare("DELETE FROM coupons WHERE id = ?").run(couponId)));
  if (!result.changes) {
    const error = new Error("Coupon not found.");
    error.code = "NOT_FOUND";
    throw error;
  }
}
