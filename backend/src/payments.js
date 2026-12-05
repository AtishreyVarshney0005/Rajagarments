import { createHmac, timingSafeEqual } from "node:crypto";

function paymentError(message, code = "PAYMENT_PROVIDER_ERROR", statusCode = 502) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

function credentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw paymentError("Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the backend.", "PAYMENT_NOT_CONFIGURED", 503);
  }
  return { keyId, keySecret };
}

async function razorpayRequest(path, options = {}) {
  const { keyId, keySecret } = credentials();
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    ...options,
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw paymentError("Razorpay returned an unreadable response.");
  }
  if (!response.ok) {
    throw paymentError(payload.error?.description || "Razorpay could not complete the request.");
  }
  return payload;
}

export function getRazorpayKeyId() {
  const { keyId } = credentials();
  return keyId;
}

export function createRazorpayOrder({ amount, receipt, notes }) {
  return razorpayRequest("/orders", {
    method: "POST",
    body: JSON.stringify({ amount, currency: "INR", receipt, notes }),
  });
}

export function getRazorpayPayment(paymentId) {
  if (!/^[A-Za-z0-9_]{5,80}$/.test(paymentId)) {
    throw paymentError("Payment reference is invalid.", "INVALID_PAYMENT", 400);
  }
  return razorpayRequest(`/payments/${encodeURIComponent(paymentId)}`);
}

export function captureRazorpayPayment(paymentId, amount) {
  if (!/^[A-Za-z0-9_]{5,80}$/.test(paymentId)) {
    throw paymentError("Payment reference is invalid.", "INVALID_PAYMENT", 400);
  }
  return razorpayRequest(`/payments/${encodeURIComponent(paymentId)}/capture`, {
    method: "POST",
    body: JSON.stringify({ amount, currency: "INR" }),
  });
}

export function createRazorpayRefund(paymentId, receipt, amount) {
  if (!/^[A-Za-z0-9_]{5,80}$/.test(paymentId)) {
    throw paymentError("Payment reference is invalid.", "INVALID_PAYMENT", 400);
  }
  return razorpayRequest(`/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: "POST",
    body: JSON.stringify({ amount, receipt, notes: { source: "customer-cancellation" } }),
  });
}

export function verifyRazorpayPaymentSignature(orderId, paymentId, signature) {
  const { keySecret } = credentials();
  if (typeof orderId !== "string" || typeof paymentId !== "string" ||
      typeof signature !== "string" || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function verifyRazorpayWebhookSignature(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    throw paymentError("Razorpay webhook is not configured. Set RAZORPAY_WEBHOOK_SECRET on the backend.", "PAYMENT_NOT_CONFIGURED", 503);
  }
  if (!Buffer.isBuffer(rawBody) || typeof signature !== "string" ||
      !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
