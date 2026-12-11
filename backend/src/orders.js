import { db, withTransaction } from "./db.js";
import { addCustomerNotification } from "./customer-data.js";

const PAYMENT_STATUSES = new Set(["Pending", "Paid", "Failed", "Refunded"]);
const ORDER_STATUSES = new Set(["New", "Processing", "Shipped", "Delivered", "Cancelled"]);

function normalizeText(value, label, maxLength, required = false) {
  const text = typeof value === "string" ? value.trim() : "";
  if (required && !text) throw new Error(`${label} is required.`);
  if (text.length > maxLength) throw new Error(`${label} is too long.`);
  return text;
}

function normalizeDate(value, label) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${label} must be a valid calendar date.`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(`${label} must be a valid calendar date.`);
  }
  return value;
}

async function validateOrder(order) {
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
  const suppliedItems = Array.isArray(order.items) && order.items.length ? order.items : null;
  const productId = order.productId === null && suppliedItems ? null : Number(order.productId);
  const quantity = Number(order.quantity ?? suppliedItems?.[0]?.quantity);
  if ((!suppliedItems && (!Number.isSafeInteger(productId) || productId < 1)) ||
      !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999) {
    throw new Error("Order product and quantity are invalid.");
  }
  const paymentStatus = order.paymentStatus || "Pending";
  const orderStatus = order.orderStatus || "New";
  if (!PAYMENT_STATUSES.has(paymentStatus)) throw new Error("Invalid payment status.");
  if (!ORDER_STATUSES.has(orderStatus)) throw new Error("Invalid order status.");
  const product = productId === null
    ? null
    : (await (db.prepare("SELECT id, name, price FROM products WHERE id = ?").get(productId)));
  if (!product && !suppliedItems) throw new Error("The selected product no longer exists.");
  const total = Number(order.total ?? (product ? product.price * quantity : NaN));
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("Order total must be a whole number greater than or equal to zero.");
  const firstItem = suppliedItems?.[0];
  const itemChanged = firstItem && (
    (firstItem.productId === null ? null : Number(firstItem.productId)) !== productId ||
    Number(firstItem.quantity) !== quantity
  );
  let items;
  if (suppliedItems?.length && !itemChanged) {
    items = await Promise.all(suppliedItems.map(async (item) => {
      const itemProductId = item.productId === null ? null : Number(item.productId);
      const itemQuantity = Number(item.quantity);
      const itemUnitPrice = Number(item.unitPrice);
      const itemProduct = itemProductId === null
        ? null
        : (await (db.prepare("SELECT id FROM products WHERE id = ?").get(itemProductId)));
      if ((itemProductId !== null && (!Number.isSafeInteger(itemProductId) || itemProductId < 1 || !itemProduct)) ||
          !Number.isSafeInteger(itemQuantity) || itemQuantity < 1 || itemQuantity > 999 ||
          !Number.isSafeInteger(itemUnitPrice) || itemUnitPrice < 0) {
        throw new Error("Order items are invalid.");
      }
      return {
        productId: itemProductId,
        productName: normalizeText(item.productName, "Product name", 200, true),
        quantity: itemQuantity,
        unitPrice: itemUnitPrice,
        size: normalizeText(item.size, "Size", 20),
        color: normalizeText(item.color, "Color", 60),
      };
    }));
  } else {
    if (!product) throw new Error("The selected product no longer exists.");
    items = [{
      productId,
      productName: product.name,
      quantity,
      unitPrice: product.price,
      size: "",
      color: "",
    }];
  }
  const discount = Number(order.discount || 0);
  if (!Number.isSafeInteger(discount) || discount < 0 || discount > total) {
    throw new Error("Order discount is invalid.");
  }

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
    productName: items[0].productName,
    quantity: items[0].quantity,
    unitPrice: items[0].unitPrice,
    items,
    total,
    discount,
    couponCode: normalizeText(order.couponCode, "Coupon code", 32),
    customerId: Number.isSafeInteger(Number(order.customerId)) && Number(order.customerId) > 0
      ? Number(order.customerId)
      : null,
    gatewayOrderId: normalizeText(order.gatewayOrderId, "Gateway order ID", 100),
    gatewayPaymentId: normalizeText(order.gatewayPaymentId, "Gateway payment ID", 100),
    shippingAddress: order.shippingAddress && typeof order.shippingAddress === "object" &&
      !Array.isArray(order.shippingAddress) ? order.shippingAddress : null,
    expectedDeliveryDate: normalizeDate(order.expectedDeliveryDate, "Expected delivery date"),
    createdAt: typeof order.createdAt === "string" && !Number.isNaN(Date.parse(order.createdAt))
      ? new Date(order.createdAt).toISOString()
      : new Date().toISOString(),
  };
}

export async function getOrders() {
  const rows = (await (db.prepare(`
    SELECT orders.*, order_items.product_id, order_items.product_name,
      order_items.quantity, order_items.unit_price, order_items.size, order_items.color
    FROM orders
    LEFT JOIN order_items ON order_items.order_id = orders.id
    ORDER BY orders.created_at DESC, orders.id DESC
  `).all()));
  const grouped = new Map();
  for (const row of rows) {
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
        customerEmail: row.customer_email,
        customerPhone: row.customer_phone,
        customerId: row.customer_id,
        paymentMethod: row.payment_method,
        paymentStatus: row.payment_status,
        orderStatus: row.order_status,
        total: row.total,
        discount: row.discount || 0,
        couponCode: row.coupon_code || "",
        gatewayOrderId: row.gateway_order_id || "",
        gatewayPaymentId: row.gateway_payment_id || "",
        expectedDeliveryDate: row.expected_delivery_date || "",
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
  return [...grouped.values()].map((order) => ({
    ...order,
    productId: order.items[0]?.productId ?? null,
    productName: order.items[0]?.productName ?? "",
    quantity: order.items[0]?.quantity ?? 1,
    unitPrice: order.items[0]?.unitPrice ?? 0,
  }));
}

export async function replaceOrders(orders) {
  if (!Array.isArray(orders) || orders.length > 10000) {
    throw new Error("Orders must be a list with no more than 10,000 entries.");
  }
  const normalized = await Promise.all(orders.map(validateOrder));
  const orderNumbers = normalized.map((order) => order.orderNumber);
  if (new Set(orderNumbers).size !== orderNumbers.length) {
    throw new Error("Order numbers must be unique.");
  }
  const orderIds = normalized.map((order) => order.id).filter((id) => id !== null);
  if (new Set(orderIds).size !== orderIds.length) throw new Error("Order IDs must be unique.");

  const existingOrders = new Map((await (db.prepare("SELECT * FROM orders").all()))
    .map((order) => [order.order_number, order]));
  (await (withTransaction(async () => {
    if (normalized.length) {
      const orderNumbers = normalized.map(() => "?").join(",");
      (await (db.prepare(`DELETE FROM orders WHERE order_number NOT IN (${orderNumbers})`)
        .run(...normalized.map((order) => order.orderNumber))));
    } else {
      (await (db.prepare("DELETE FROM orders").run()));
    }
    const orderIdValue = db.isPostgres ? "COALESCE(?, nextval(pg_get_serial_sequence('orders', 'id')))" : "?";
    const upsertOrder = db.prepare(`
      INSERT INTO orders(
        id, order_number, customer_name, customer_email, customer_phone, customer_id,
        payment_method, payment_status, order_status, total, discount, coupon_code,
        shipping_address_json, gateway_order_id, gateway_payment_id, expected_delivery_date,
        created_at, updated_at
      )
      VALUES (${orderIdValue}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(order_number) DO UPDATE SET
        customer_name = excluded.customer_name,
        customer_email = excluded.customer_email,
        customer_phone = excluded.customer_phone,
        customer_id = excluded.customer_id,
        payment_method = excluded.payment_method,
        payment_status = excluded.payment_status,
        order_status = excluded.order_status,
        total = excluded.total,
        discount = excluded.discount,
        coupon_code = excluded.coupon_code,
        shipping_address_json = excluded.shipping_address_json,
        gateway_order_id = excluded.gateway_order_id,
        gateway_payment_id = excluded.gateway_payment_id,
        expected_delivery_date = excluded.expected_delivery_date,
        created_at = excluded.created_at,
        updated_at = datetime('now')
    `);
    const deleteItems = db.prepare("DELETE FROM order_items WHERE order_id = ?");
    const insertItem = db.prepare(`
      INSERT INTO order_items(order_id, product_id, product_name, quantity, unit_price, size, color)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const order of normalized) {
      const previous = existingOrders.get(order.orderNumber);
      const matchedAccount = order.customerEmail
        ? (await (db.prepare("SELECT id FROM customer_accounts WHERE lower(email) = lower(?)").get(order.customerEmail)))
        : null;
      const linkedCustomerId = matchedAccount?.id || previous?.customer_id || order.customerId || null;
      const orderId = previous?.id || order.id;
      await upsertOrder.run(
        orderId,
        order.orderNumber,
        order.customerName,
        order.customerEmail,
        order.customerPhone,
        linkedCustomerId,
        order.paymentMethod,
        order.paymentStatus,
        order.orderStatus,
        order.total,
        order.discount || previous?.discount || 0,
        order.couponCode || previous?.coupon_code || null,
        JSON.stringify(order.shippingAddress || JSON.parse(previous?.shipping_address_json || "{}")),
        order.gatewayOrderId || previous?.gateway_order_id || null,
        order.gatewayPaymentId || previous?.gateway_payment_id || null,
        order.expectedDeliveryDate,
        order.createdAt.replace("T", " ").replace("Z", ""),
      );
      const saved = (await (db.prepare("SELECT id FROM orders WHERE order_number = ?").get(order.orderNumber)));
      await deleteItems.run(saved.id);
      for (const item of order.items) {
        await insertItem.run(saved.id, item.productId, item.productName,
          item.quantity, item.unitPrice, item.size, item.color);
      }
      const prior = previous;
      if (linkedCustomerId && (!prior ||
          prior.order_status !== order.orderStatus ||
          prior.payment_status !== order.paymentStatus ||
          prior.expected_delivery_date !== order.expectedDeliveryDate)) {
        const delivered = prior
          && prior.order_status !== order.orderStatus
          && order.orderStatus === "Delivered";
        const deliveryDateChanged = prior
          && prior.expected_delivery_date !== order.expectedDeliveryDate;
        (await (addCustomerNotification(linkedCustomerId, "order",
          delivered
            ? "Order delivered"
            : deliveryDateChanged
              ? "Expected delivery updated"
              : prior
                ? "Order status updated"
                : "Order placed",
          delivered
            ? `Your order ${order.orderNumber} has been delivered. We hope you enjoy it.`
            : deliveryDateChanged
              ? order.expectedDeliveryDate
                ? `Your order ${order.orderNumber} is expected to arrive by ${order.expectedDeliveryDate}.`
                : `The expected delivery date for order ${order.orderNumber} is being updated.`
              : prior
                ? `Order ${order.orderNumber} is now ${order.orderStatus}; payment status is ${order.paymentStatus}.`
                : `Order ${order.orderNumber} has been added to your order history.`)));
      }
    }
  })));
  await db.syncIdentity("orders");
  return (await (getOrders()));
}

export async function getCustomers() {
  const registeredAccounts = (await (db.prepare(`
    SELECT id, name, email, phone, date_of_birth, created_at, last_login_at
    FROM customer_accounts
    ORDER BY created_at DESC, id DESC
  `).all()));
  const orderCustomers = (await (db.prepare(`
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
  `).all()));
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
      phone: account.phone || orders?.phone || "",
      dateOfBirth: account.date_of_birth || "",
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

export async function getDashboardSummary() {
  const products = (await (db.prepare(`
    SELECT COUNT(*) AS count,
      COALESCE(SUM(stock), 0) AS stock_units,
      SUM(CASE WHEN stock IS NOT NULL AND stock <= 5 THEN 1 ELSE 0 END) AS low_stock
    FROM products
  `).get()));
  const categories = (await (db.prepare("SELECT COUNT(*) AS count FROM categories").get())).count;
  const orders = (await (db.prepare("SELECT COUNT(*) AS count FROM orders").get())).count;
  const sales = (await (db.prepare("SELECT COALESCE(SUM(total), 0) AS total FROM orders WHERE payment_status = 'Paid'").get())).total;
  const customers = (await (getCustomers())).length;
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
