import { randomBytes } from "node:crypto";
import { db, withTransaction } from "./db.js";
import { addCustomerNotification, getCustomerOrder } from "./customer-data.js";
import {
  captureRazorpayPayment,
  createRazorpayOrder,
  createRazorpayRefund,
  getRazorpayKeyId,
  getRazorpayPayment,
  verifyRazorpayPaymentSignature,
} from "./payments.js";

function checkoutError(message, code = "INVALID_CHECKOUT", statusCode = 400) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

function makeOrderNumber() {
  return `RG-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

async function getCoupon(code, subtotal) {
  const normalized = typeof code === "string" ? code.trim().toUpperCase() : "";
  if (!normalized) return { code: "", discount: 0 };
  const coupon = (await (db.prepare(`
    SELECT * FROM coupons WHERE lower(code) = lower(?) AND active = 1
      AND (starts_at IS NULL OR starts_at <= datetime('now'))
      AND (expires_at IS NULL OR expires_at >= datetime('now'))
      AND (max_uses IS NULL OR uses_count < max_uses)
  `).get(normalized)));
  if (!coupon) throw checkoutError("This coupon is invalid, expired, or no longer available.");
  if (subtotal < coupon.minimum_order) {
    throw checkoutError(`This coupon requires a minimum order of ₹${coupon.minimum_order}.`);
  }
  const discount = coupon.discount_type === "percent"
    ? Math.floor(subtotal * coupon.discount_value / 100)
    : coupon.discount_value;
  return { code: coupon.code, discount: Math.min(subtotal, discount), id: coupon.id };
}

export async function createCustomerCheckout(customerId, input) {
  const id = Number(customerId);
  if (input?.paymentMethod !== undefined &&
      !["Razorpay", "COD"].includes(input.paymentMethod)) {
    throw checkoutError("Choose a supported payment method.");
  }
  const paymentMethod = input?.paymentMethod === "COD" ? "COD" : "Razorpay";
  if (!Number.isSafeInteger(id) || id < 1) throw checkoutError("Customer session is invalid.", "UNAUTHENTICATED", 401);
  if (!Array.isArray(input?.items) || input.items.length < 1 || input.items.length > 30) {
    throw checkoutError("Your cart is empty or contains too many items.");
  }
  const account = (await (db.prepare("SELECT name, email, phone FROM customer_accounts WHERE id = ?").get(id)));
  if (!account) throw checkoutError("Customer account not found.", "NOT_FOUND", 404);
  const address = (await (db.prepare("SELECT * FROM customer_addresses WHERE id = ? AND customer_id = ?")
    .get(Number(input.addressId), id)));
  if (!address) throw checkoutError("Choose one of your saved delivery addresses.");

  const merged = new Map();
  for (const item of input.items) {
    const productId = Number(item?.productId);
    const quantity = Number(item?.quantity);
    if (!Number.isSafeInteger(productId) || productId < 1 ||
        !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
      throw checkoutError("Cart contains an invalid product or quantity.");
    }
    const size = typeof item.size === "string" ? item.size.trim().slice(0, 20) : "";
    const color = typeof item.color === "string" ? item.color.trim().slice(0, 60) : "";
    const key = `${productId}:${size}:${color}`;
    const current = merged.get(key);
    merged.set(key, { productId, quantity: quantity + (current?.quantity || 0), size, color });
  }
  const items = [...merged.values()];
  if (items.some((item) => item.quantity > 10)) throw checkoutError("A product cannot exceed quantity 10.");
  const quantityByProduct = new Map();
  items.forEach((item) => quantityByProduct.set(
    item.productId,
    (quantityByProduct.get(item.productId) || 0) + item.quantity,
  ));
  const catalogItems = await Promise.all(items.map(async (item) => {
    const product = (await (db.prepare("SELECT id, name, price, stock FROM products WHERE id = ?").get(item.productId)));
    if (!product) throw checkoutError("A cart product is no longer available.");
    if (product.stock !== null && product.stock < quantityByProduct.get(item.productId)) {
      throw checkoutError(`${product.name} does not have enough stock.`);
    }
    return { ...item, productName: product.name, unitPrice: product.price };
  }));
  const subtotal = catalogItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  if (!Number.isSafeInteger(subtotal) || subtotal < 1 || subtotal > 10000000) {
    throw checkoutError("Order total is outside the allowed range.");
  }
  const coupon = (await (getCoupon(input.couponCode, subtotal)));
  const total = subtotal - coupon.discount;
  const orderNumber = makeOrderNumber();
  let gatewayOrder = null;
  if (paymentMethod === "Razorpay") {
    const receipt = orderNumber.replace(/[^A-Z0-9]/g, "").slice(0, 40);
    gatewayOrder = await createRazorpayOrder({
      amount: total * 100,
      receipt,
      notes: { order_number: orderNumber, customer_id: String(id) },
    });
    if (!gatewayOrder?.id || gatewayOrder.amount !== total * 100 || gatewayOrder.currency !== "INR") {
      throw checkoutError("Razorpay returned an invalid order response.", "PAYMENT_PROVIDER_ERROR", 502);
    }
  }

  const addressSnapshot = {
    fullName: address.full_name,
    phone: address.phone,
    addressLine1: address.address_line1,
    addressLine2: address.address_line2,
    city: address.city,
    state: address.state,
    postalCode: address.postal_code,
    country: address.country,
  };
  (await (withTransaction(async () => {
    const result = (await (db.prepare(`
      INSERT INTO orders(
        order_number, customer_name, customer_email, customer_phone, customer_id,
        payment_method, payment_status, order_status, total, discount, coupon_code,
        shipping_address_json, gateway_order_id
      ) VALUES (?, ?, ?, ?, ?, ?, 'Pending', 'New', ?, ?, ?, ?, ?)
    `).run(orderNumber, address.full_name || account.name, account.email, address.phone || account.phone,
      id, paymentMethod, total, coupon.discount, coupon.code || null,
      JSON.stringify(addressSnapshot), gatewayOrder?.id || null)));
    const orderId = Number(result.lastInsertRowid);
    const insertItem = db.prepare(`
      INSERT INTO order_items(order_id, product_id, product_name, quantity, unit_price, size, color)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of catalogItems) {
      await insertItem.run(orderId, item.productId, item.productName,
        item.quantity, item.unitPrice, item.size, item.color);
    }
    if (gatewayOrder) {
      (await (db.prepare(`
        INSERT INTO payment_transactions(order_number, provider, provider_order_id, amount, status)
        VALUES (?, 'Razorpay', ?, ?, 'created')
      `).run(orderNumber, gatewayOrder.id, total * 100)));
      (await (addCustomerNotification(id, "payment", "Payment started",
        `Payment for order ${orderNumber} is waiting for confirmation.`)));
    } else {
      const updateStock = db.prepare(`
        UPDATE products SET stock = stock - ?, updated_at = datetime('now')
        WHERE id = ? AND stock IS NOT NULL AND stock >= ?
      `);
      for (const line of catalogItems) {
        const product = (await (db.prepare("SELECT stock FROM products WHERE id = ?").get(line.productId)));
        if (product.stock !== null) {
          const result = (await (updateStock.run(line.quantity, line.productId, line.quantity)));
          if (result.changes !== 1) throw checkoutError(`${line.productName} does not have enough stock.`);
        }
      }
      if (coupon.code) {
        (await (db.prepare("UPDATE coupons SET uses_count = uses_count + 1 WHERE lower(code) = lower(?)").run(coupon.code)));
      }
      (await (addCustomerNotification(id, "order", "Order placed",
        `Your cash on delivery order ${orderNumber} has been placed.`)));
    }
  })));

  if (!gatewayOrder) return { orderNumber, paymentMethod, customer: { name: account.name } };
  return {
    orderNumber,
    paymentMethod,
    razorpayOrderId: gatewayOrder.id,
    amount: gatewayOrder.amount,
    currency: gatewayOrder.currency,
    keyId: getRazorpayKeyId(),
    customer: { name: account.name, email: account.email, phone: account.phone },
  };
}

async function finalizePayment(gatewayOrderId, paymentId) {
  const order = (await (db.prepare(`
    SELECT id, order_number, customer_id, total, payment_status, gateway_order_id
    FROM orders WHERE gateway_order_id = ?
  `).get(gatewayOrderId)));
  if (!order) throw checkoutError("Payment order was not found.", "NOT_FOUND", 404);
  if (order.payment_status === "Paid") return order.order_number;

  let payment = await getRazorpayPayment(paymentId);
  if (payment.order_id !== gatewayOrderId || payment.amount !== order.total * 100 ||
      payment.currency !== "INR") {
    throw checkoutError("Payment details do not match this order.", "INVALID_PAYMENT", 400);
  }
  if (payment.status === "authorized") {
    payment = await captureRazorpayPayment(paymentId, payment.amount);
  }
  if (payment.status !== "captured") {
    throw checkoutError("Payment has not been captured yet.", "PAYMENT_PENDING", 409);
  }

  (await (withTransaction(async () => {
    const current = (await (db.prepare("SELECT payment_status FROM orders WHERE id = ?").get(order.id)));
    if (current.payment_status === "Paid") return;
    (await (db.prepare(`
      UPDATE orders SET payment_status = 'Paid', gateway_payment_id = ?,
        updated_at = datetime('now') WHERE id = ?
    `).run(paymentId, order.id)));
    (await (db.prepare(`
      UPDATE payment_transactions SET provider_payment_id = ?, status = 'paid',
        updated_at = datetime('now') WHERE provider_order_id = ?
    `).run(paymentId, gatewayOrderId)));
    const couponCode = (await (db.prepare("SELECT coupon_code FROM orders WHERE id = ?").get(order.id))).coupon_code;
    if (couponCode) {
      (await (db.prepare("UPDATE coupons SET uses_count = uses_count + 1 WHERE lower(code) = lower(?)").run(couponCode)));
    }
    const lines = (await (db.prepare("SELECT product_id, quantity FROM order_items WHERE order_id = ? AND product_id IS NOT NULL")
      .all(order.id)));
    const updateStock = db.prepare(`
      UPDATE products SET stock = stock - ?, updated_at = datetime('now')
      WHERE id = ? AND stock IS NOT NULL AND stock >= ?
    `);
    for (const line of lines) await updateStock.run(line.quantity, line.product_id, line.quantity);
    (await (addCustomerNotification(order.customer_id, "payment", "Payment received",
      `Payment for order ${order.order_number} has been confirmed.`)));
  })));
  return order.order_number;
}

export async function verifyCustomerCheckout(customerId, input) {
  const id = Number(customerId);
  const gatewayOrderId = typeof input?.razorpay_order_id === "string" ? input.razorpay_order_id : "";
  const paymentId = typeof input?.razorpay_payment_id === "string" ? input.razorpay_payment_id : "";
  const signature = input?.razorpay_signature;
  const ownedOrder = (await (db.prepare(`
    SELECT gateway_order_id FROM orders WHERE gateway_order_id = ? AND customer_id = ?
  `).get(gatewayOrderId, id)));
  if (!ownedOrder) throw checkoutError("Payment order not found.", "NOT_FOUND", 404);
  if (!verifyRazorpayPaymentSignature(gatewayOrderId, paymentId, signature)) {
    throw checkoutError("Razorpay payment signature is invalid.", "INVALID_PAYMENT", 400);
  }
  return (await (finalizePayment(gatewayOrderId, paymentId)));
}

export async function handleRazorpayWebhook(event) {
  if (event.event === "payment.captured" || event.event === "order.paid") {
    const payment = event.payload?.payment?.entity;
    if (payment?.order_id && payment?.id) {
      await (await (finalizePayment(payment.order_id, payment.id)));
    }
  } else if (event.event === "payment.failed") {
    const payment = event.payload?.payment?.entity;
    if (payment?.order_id) {
      (await (withTransaction(async () => {
        const order = (await (db.prepare("SELECT order_number, customer_id, payment_status FROM orders WHERE gateway_order_id = ?")
          .get(payment.order_id)));
        if (!order || order.payment_status === "Paid") return;
        (await (db.prepare("UPDATE orders SET payment_status = 'Failed', updated_at = datetime('now') WHERE gateway_order_id = ?")
          .run(payment.order_id)));
        (await (db.prepare("UPDATE payment_transactions SET status = 'failed', updated_at = datetime('now') WHERE provider_order_id = ?")
          .run(payment.order_id)));
        (await (addCustomerNotification(order.customer_id, "payment", "Payment failed",
          `Payment for order ${order.order_number} was not successful.`)));
      })));
    }
  } else if (event.event === "refund.processed" || event.event === "refund.failed") {
    const refund = event.payload?.refund?.entity;
    if (refund?.id) {
      const transaction = (await (db.prepare("SELECT order_number FROM payment_transactions WHERE refund_id = ?")
        .get(refund.id)));
      if (transaction) {
        const paid = event.event === "refund.processed";
        const order = (await (db.prepare(`
          SELECT customer_id, order_number FROM orders WHERE order_number = ?
        `).get(transaction.order_number)));
        (await (withTransaction(async () => {
          (await (db.prepare(`
            UPDATE payment_transactions SET status = ?, updated_at = datetime('now')
            WHERE refund_id = ?
          `).run(paid ? "refunded" : "paid", refund.id)));
          if (paid) {
            (await (db.prepare(`
              UPDATE orders SET payment_status = 'Refunded', updated_at = datetime('now')
              WHERE order_number = ?
            `).run(transaction.order_number)));
          }
          if (order) {
            (await (addCustomerNotification(order.customer_id, "refund",
              paid ? "Refund processed" : "Refund could not be processed",
              paid
                ? `The refund for order ${order.order_number} was processed by Razorpay.`
                : `The refund for order ${order.order_number} failed. Please contact support.`)));
          }
        })));
      }
    }
  }
}

export async function cancelAndRefundCustomerOrder(customerId, orderNumber) {
  const id = Number(customerId);
  const order = (await (db.prepare(`
    SELECT id, order_number, order_status, payment_status, payment_method, gateway_payment_id, total
    FROM orders WHERE order_number = ? AND customer_id = ?
  `).get(orderNumber, id)));
  if (!order) throw checkoutError("Order not found.", "NOT_FOUND", 404);
  if (!["New", "Processing"].includes(order.order_status)) {
    throw checkoutError("Only new or processing orders can be cancelled.", "ORDER_NOT_CANCELLABLE", 409);
  }
  if (order.payment_status === "Paid") {
    if (!order.gateway_payment_id) {
      throw checkoutError("This order was paid manually. Contact support to request a cancellation and refund.", "MANUAL_REFUND", 409);
    }
    const refund = await createRazorpayRefund(
      order.gateway_payment_id,
      `cancel-${order.order_number}`.slice(0, 40),
      order.total * 100,
    );
    (await (withTransaction(async () => {
      (await (db.prepare(`
        UPDATE orders SET order_status = 'Cancelled', updated_at = datetime('now') WHERE id = ?
      `).run(order.id)));
      (await (db.prepare(`
        UPDATE payment_transactions SET refund_id = ?, status = ?,
          updated_at = datetime('now') WHERE order_number = ?
      `).run(refund.id, refund.status === "processed" ? "refunded" : "refund_pending", order.order_number)));
      if (refund.status === "processed") {
        (await (db.prepare("UPDATE orders SET payment_status = 'Refunded' WHERE id = ?").run(order.id)));
      }
      (await (addCustomerNotification(id, "refund", "Cancellation and refund started",
        `Order ${order.order_number} was cancelled. Refund status: ${refund.status}.`)));
    })));
  } else {
    (await (withTransaction(async () => {
      (await (db.prepare(`
        UPDATE orders SET order_status = 'Cancelled', updated_at = datetime('now') WHERE id = ?
      `).run(order.id)));
      if (order.payment_method === "COD") {
        const lines = (await (db.prepare(
          "SELECT product_id, quantity FROM order_items WHERE order_id = ? AND product_id IS NOT NULL",
        ).all(order.id)));
        const restoreStock = db.prepare(`
          UPDATE products SET stock = stock + ?, updated_at = datetime('now')
          WHERE id = ? AND stock IS NOT NULL
        `);
        for (const line of lines) await restoreStock.run(line.quantity, line.product_id);
      }
      (await (addCustomerNotification(id, "order", "Order cancelled", `Order ${order.order_number} was cancelled.`)));
    })));
  }
  return (await (getCustomerOrder(id, order.order_number)));
}
