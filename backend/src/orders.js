import { db, withTransaction } from "./db.js";

const PAYMENT_STATUSES = new Set(["Pending", "Paid", "Failed", "Refunded"]);
const ORDER_STATUSES = new Set(["New", "Processing", "Shipped", "Delivered", "Cancelled"]);

function normalizeText(value, label, maxLength, required = false) {
  const text = typeof value === "string" ? value.trim() : "";
  if (required && !text) throw new Error(`${label} is required.`);
  if (text.length > maxLength) throw new Error(`${label} is too long.`);
  return text;
}

function validateOrder(order) {
  if (!order || typeof order !== "object" || Array.isArray(order)) {
    throw new Error("Each order must be an object.");
  }
  const customerName = normalizeText(order.customerName, "Customer name", 120, true);
  const customerEmail = normalizeText(order.customerEmail, "Customer email", 254);
  const customerPhone = normalizeText(order.customerPhone, "Customer phone", 40);
  if (!customerEmail && !customerPhone) {
    throw new Error("Add at least one customer contact: email or phone.");
  }
  if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    throw new Error("Enter a valid customer email address.");
  }
  const productId = Number(order.productId);
  const quantity = Number(order.quantity);
  if (!Number.isSafeInteger(productId) || productId < 1 ||
      !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999) {
    throw new Error("Order product and quantity are invalid.");
  }
  const paymentStatus = order.paymentStatus || "Pending";
  const orderStatus = order.orderStatus || "New";
  if (!PAYMENT_STATUSES.has(paymentStatus)) throw new Error("Invalid payment status.");
  if (!ORDER_STATUSES.has(orderStatus)) throw new Error("Invalid order status.");
  const product = db.prepare("SELECT id, name, price FROM products WHERE id = ?").get(productId);
  if (!product) throw new Error("The selected product no longer exists.");
  const total = Number(order.total ?? product.price * quantity);
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("Order total must be a whole number greater than or equal to zero.");

  return {
    id: Number.isSafeInteger(Number(order.id)) && Number(order.id) > 0 ? Number(order.id) : null,
    orderNumber: typeof order.orderNumber === "string" && /^RG-[A-Z0-9-]{3,30}$/i.test(order.orderNumber)
      ? order.orderNumber
      : `RG-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    customerName,
    customerEmail,
    customerPhone,
    paymentMethod: normalizeText(order.paymentMethod || "Manual", "Payment method", 60, true),
    paymentStatus,
    orderStatus,
    productId,
    productName: product.name,
    quantity,
    unitPrice: product.price,
    total,
    createdAt: typeof order.createdAt === "string" && !Number.isNaN(Date.parse(order.createdAt))
      ? new Date(order.createdAt).toISOString()
      : new Date().toISOString(),
  };
}

export function getOrders() {
  return db.prepare(`
    SELECT orders.*, order_items.product_id, order_items.product_name,
      order_items.quantity, order_items.unit_price
    FROM orders
    LEFT JOIN order_items ON order_items.order_id = orders.id
    ORDER BY orders.created_at DESC, orders.id DESC
  `).all().map((order) => ({
    id: order.id,
    orderNumber: order.order_number,
    customerName: order.customer_name,
    customerEmail: order.customer_email,
    customerPhone: order.customer_phone,
    paymentMethod: order.payment_method,
    paymentStatus: order.payment_status,
    orderStatus: order.order_status,
    total: order.total,
    productId: order.product_id,
    productName: order.product_name,
    quantity: order.quantity,
    unitPrice: order.unit_price,
    createdAt: new Date(`${order.created_at.replace(" ", "T")}Z`).toISOString(),
  }));
}

export function replaceOrders(orders) {
  if (!Array.isArray(orders) || orders.length > 10000) {
    throw new Error("Orders must be a list with no more than 10,000 entries.");
  }
  const normalized = orders.map(validateOrder);
  const orderNumbers = normalized.map((order) => order.orderNumber);
  if (new Set(orderNumbers).size !== orderNumbers.length) {
    throw new Error("Order numbers must be unique.");
  }
  const orderIds = normalized.map((order) => order.id).filter((id) => id !== null);
  if (new Set(orderIds).size !== orderIds.length) throw new Error("Order IDs must be unique.");

  withTransaction(() => {
    db.prepare("DELETE FROM orders").run();
    const insertOrder = db.prepare(`
      INSERT INTO orders(
        id, order_number, customer_name, customer_email, customer_phone,
        payment_method, payment_status, order_status, total, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `);
    const insertItem = db.prepare(`
      INSERT INTO order_items(order_id, product_id, product_name, quantity, unit_price)
      VALUES (?, ?, ?, ?, ?)
    `);

    normalized.forEach((order) => {
      const result = insertOrder.run(
        order.id,
        order.orderNumber,
        order.customerName,
        order.customerEmail,
        order.customerPhone,
        order.paymentMethod,
        order.paymentStatus,
        order.orderStatus,
        order.total,
        order.createdAt.replace("T", " ").replace("Z", ""),
      );
      insertItem.run(
        Number(result.lastInsertRowid),
        order.productId,
        order.productName,
        order.quantity,
        order.unitPrice,
      );
    });
  });
  return getOrders();
}

export function getCustomers() {
  const registeredAccounts = db.prepare(`
    SELECT id, name, email, created_at, last_login_at
    FROM customer_accounts
    ORDER BY created_at DESC, id DESC
  `).all();
  const orderCustomers = db.prepare(`
    SELECT
      customer_name AS name,
      customer_email AS email,
      customer_phone AS phone,
      COUNT(*) AS order_count,
      SUM(CASE WHEN payment_status = 'Paid' THEN total ELSE 0 END) AS paid_total,
      MAX(created_at) AS last_order
    FROM orders
    GROUP BY lower(CASE
      WHEN customer_email <> '' THEN customer_email
      WHEN customer_phone <> '' THEN customer_phone
      ELSE customer_name
    END)
    ORDER BY last_order DESC
  `).all();
  const ordersByEmail = new Map(
    orderCustomers
      .filter((customer) => customer.email)
      .map((customer) => [customer.email.toLowerCase(), customer]),
  );
  const customers = registeredAccounts.map((account) => {
    const orders = ordersByEmail.get(account.email.toLowerCase());
    if (orders) ordersByEmail.delete(account.email.toLowerCase());
    return {
      name: account.name,
      email: account.email,
      phone: orders?.phone || "",
      orderCount: orders?.order_count || 0,
      spend: orders?.paid_total || 0,
      lastOrder: orders?.last_order
        ? new Date(`${orders.last_order.replace(" ", "T")}Z`).toISOString()
        : null,
      registered: true,
      createdAt: new Date(`${account.created_at.replace(" ", "T")}Z`).toISOString(),
      lastLoginAt: new Date(`${account.last_login_at.replace(" ", "T")}Z`).toISOString(),
    };
  });

  orderCustomers
    .filter((customer) => !customer.email || ordersByEmail.has(customer.email.toLowerCase()))
    .forEach((customer) => customers.push({
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      orderCount: customer.order_count,
      spend: customer.paid_total || 0,
      lastOrder: new Date(`${customer.last_order.replace(" ", "T")}Z`).toISOString(),
      registered: false,
      createdAt: null,
      lastLoginAt: null,
    }));

  return customers;
}

export function getDashboardSummary() {
  const products = db.prepare(`
    SELECT COUNT(*) AS count,
      COALESCE(SUM(stock), 0) AS stock_units,
      SUM(CASE WHEN stock IS NOT NULL AND stock <= 5 THEN 1 ELSE 0 END) AS low_stock
    FROM products
  `).get();
  const categories = db.prepare("SELECT COUNT(*) AS count FROM categories").get().count;
  const orders = db.prepare("SELECT COUNT(*) AS count FROM orders").get().count;
  const sales = db.prepare("SELECT COALESCE(SUM(total), 0) AS total FROM orders WHERE payment_status = 'Paid'").get().total;
  const customers = getCustomers().length;
  return {
    productCount: products.count,
    categoryCount: categories,
    orderCount: orders,
    customerCount: customers,
    inventoryUnits: products.stock_units,
    lowStockCount: products.low_stock || 0,
    paidSales: sales,
  };
}
