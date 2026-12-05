import { useMemo, useState } from "react";
import {
  CircleAlert,
  Eye,
  LifeBuoy,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Star,
  Ticket,
  Trash2,
  X,
} from "lucide-react";
import { inr } from "../data.js";

const PAYMENT_STATUSES = ["Pending", "Paid", "Failed", "Refunded"];
const ORDER_STATUSES = ["New", "Processing", "Shipped", "Delivered", "Cancelled"];

function OrderDialog({ order, products, onClose, onSave }) {
  const initialProduct = products.find((product) => product.id === order?.productId) || products[0];
  const [productId, setProductId] = useState(initialProduct?.id ?? "");
  const [quantity, setQuantity] = useState(order?.quantity || 1);
  const [total, setTotal] = useState(order?.total ?? initialProduct?.price ?? "");
  const [error, setError] = useState("");

  const handleProductChange = (event) => {
    const nextId = Number(event.target.value);
    setProductId(nextId);
    const selected = products.find((product) => product.id === nextId);
    if (selected) setTotal(selected.price * quantity);
  };

  const handleQuantityChange = (event) => {
    const nextQuantity = Number(event.target.value);
    setQuantity(nextQuantity);
    const selected = products.find((product) => product.id === Number(productId));
    if (selected) setTotal(selected.price * nextQuantity);
  };

  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    const fields = new FormData(event.currentTarget);
    const customerName = String(fields.get("customerName") || "").trim();
    const customerEmail = String(fields.get("customerEmail") || "").trim();
    const customerPhone = String(fields.get("customerPhone") || "").trim();
    const selectedProduct = products.find((product) => product.id === Number(productId));
    const orderTotal = Number(total);

    if (!customerName || (!customerEmail && !customerPhone) || !selectedProduct) {
      setError("Enter the customer name, at least one contact detail, and a product.");
      return;
    }
    if (!Number.isFinite(orderTotal) || orderTotal <= 0 || !Number.isInteger(quantity) || quantity < 1) {
      setError("Enter a valid order total and quantity.");
      return;
    }

    setSaving(true);
    try {
      await onSave({
      ...order,
      id: order?.id || `RG-${Date.now()}`,
      orderNumber: order?.orderNumber || `RG-${String(Date.now()).slice(-7)}`,
      createdAt: order?.createdAt || new Date().toISOString(),
      customerName,
      customerEmail,
      customerPhone,
      productId: selectedProduct.id,
      productName: selectedProduct.name,
      quantity,
      total: orderTotal,
      paymentMethod: String(fields.get("paymentMethod") || "").trim(),
      paymentStatus: String(fields.get("paymentStatus") || "Pending"),
      orderStatus: String(fields.get("orderStatus") || "New"),
      });
    } catch (saveError) {
      setError(saveError.message || "The order could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="admin-product-modal" role="dialog" aria-modal="true" aria-labelledby="admin-order-dialog-title">
        <div className="admin-modal-heading">
          <div>
            <span className="admin-overline">{order?.gatewayOrderId ? "RAZORPAY ORDER" : "STORE ORDER"}</span>
            <h2 id="admin-order-dialog-title">{order ? "Edit order" : "Add order"}</h2>
          </div>
          <button type="button" className="admin-icon-button" aria-label="Close dialog" onClick={onClose} disabled={saving}><X size={20} /></button>
        </div>
        <form className="admin-product-form" onSubmit={submit}>
          <label>Customer name<input name="customerName" defaultValue={order?.customerName || ""} maxLength="100" required /></label>
          <div className="admin-form-row">
            <label>Email<input name="customerEmail" type="email" defaultValue={order?.customerEmail || ""} /></label>
            <label>Phone<input name="customerPhone" type="tel" defaultValue={order?.customerPhone || ""} /></label>
          </div>
          {order?.shippingAddress?.addressLine1 && <div className="admin-local-note">
            <ShoppingBag size={17} />
            <span>Delivery: {[order.shippingAddress.addressLine1, order.shippingAddress.addressLine2, order.shippingAddress.city, order.shippingAddress.state, order.shippingAddress.postalCode, order.shippingAddress.country].filter(Boolean).join(", ")}</span>
          </div>}
          {order?.items?.length > 1 ? (
            <div className="admin-local-note"><ShoppingBag size={17} /><span>This checkout order contains multiple items. Its line items are preserved while order details or status are edited.</span></div>
          ) : (
            <div className="admin-form-row">
              <label>Product
                <select value={productId} onChange={handleProductChange} required>
                  {products.map((product) => <option value={product.id} key={product.id}>{product.name}</option>)}
                </select>
              </label>
              <label>Quantity<input type="number" min="1" max="999" step="1" value={quantity} onChange={handleQuantityChange} required /></label>
            </div>
          )}
          <div className="admin-form-row">
            <label>Order total (₹)<input type="number" min="1" step="1" value={total} onChange={(event) => setTotal(event.target.value)} required /></label>
            <label>Payment method<input name="paymentMethod" defaultValue={order?.paymentMethod || "Cash on delivery"} maxLength="50" /></label>
          </div>
          <div className="admin-form-row">
            <label>Payment status
              <select name="paymentStatus" defaultValue={order?.paymentStatus || "Pending"}>
                {PAYMENT_STATUSES.map((status) => <option key={status}>{status}</option>)}
              </select>
            </label>
            <label>Order status
              <select name="orderStatus" defaultValue={order?.orderStatus || "New"}>
                {ORDER_STATUSES.map((status) => <option key={status}>{status}</option>)}
              </select>
            </label>
          </div>
          {error && <p className="admin-form-error" role="alert">{error}</p>}
          <div className="admin-modal-actions">
            <button type="button" className="admin-secondary-button" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="admin-primary-button" disabled={saving}>{saving ? "Saving..." : order ? "Save order" : "Create order"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function OrdersManager({ orders, products, onOrdersChange }) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [editingOrder, setEditingOrder] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const filteredOrders = useMemo(() => {
    const term = query.trim().toLowerCase();
    return [...orders]
      .filter((order) => statusFilter === "All statuses" || order.orderStatus === statusFilter)
      .filter((order) => !term || `${order.orderNumber} ${order.customerName} ${order.customerEmail} ${order.customerPhone}`.toLowerCase().includes(term))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [orders, query, statusFilter]);

  const saveOrder = async (order) => {
    const nextOrders = orders.some((item) => item.id === order.id)
      ? orders.map((item) => item.id === order.id ? order : item)
      : [order, ...orders];
    try {
      await onOrdersChange(nextOrders);
      setNotice(orders.some((item) => item.id === order.id) ? "Order updated." : "Order added.");
      setDialogOpen(false);
      setEditingOrder(null);
    } catch (error) {
      setNotice(`Order could not be saved: ${error.message}`);
      throw error;
    }
  };

  const deleteOrder = async (order) => {
    if (!window.confirm(`Delete order ${order.orderNumber}?`)) return;
    try {
      await onOrdersChange(orders.filter((item) => item.id !== order.id));
      setNotice("Order deleted.");
    } catch (error) {
      setNotice(`Order could not be deleted: ${error.message}`);
    }
  };

  return (
    <section className="admin-data-page">
      <div className="admin-page-heading">
        <div><span className="admin-overline">CUSTOMER FULFILMENT</span><h1>Orders<span>.</span></h1><p>Add and track orders entered by the store owner.</p></div>
        <button type="button" className="admin-primary-button" onClick={() => { setEditingOrder(null); setDialogOpen(true); }} disabled={!products.length}><Plus size={19} /> Add order</button>
      </div>
      <div className="admin-local-note"><CircleAlert size={18} /><span>Store-entered orders and Razorpay checkout orders are stored here; customer status and payment records synchronize from the backend.</span></div>
      {notice && <div className="admin-notice" role="status">{notice}<button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={17} /></button></div>}
      <section className="admin-panel admin-data-panel">
        <div className="admin-products-toolbar">
          <label className="admin-search"><Search size={18} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search order or customer..." aria-label="Search orders and customers" /></label>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by order status">
            <option>All statuses</option>{ORDER_STATUSES.map((status) => <option key={status}>{status}</option>)}
          </select>
          <span className="admin-results-count">{filteredOrders.length} of {orders.length} orders</span>
        </div>
        <div className="admin-table-scroll">
          <table className="admin-product-table admin-orders-table">
            <thead><tr><th>ORDER</th><th>CUSTOMER</th><th>TOTAL</th><th>PAYMENT</th><th>FULFILMENT</th><th>DATE</th><th><span className="admin-visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {filteredOrders.map((order) => (
                <tr key={order.id}>
                  <td><strong>{order.orderNumber}</strong><small className="admin-order-product">{(order.items || []).map((item) => `${item.quantity} × ${item.productName}`).join(" · ") || `${order.quantity} × ${order.productName}`}</small></td>
                  <td><strong>{order.customerName}</strong><small className="admin-order-customer">{order.customerEmail || order.customerPhone}</small>{order.shippingAddress?.addressLine1 && <small className="admin-order-customer">{[order.shippingAddress.addressLine1, order.shippingAddress.city, order.shippingAddress.state, order.shippingAddress.postalCode].filter(Boolean).join(", ")}</small>}</td>
                  <td><strong>{inr(order.total)}</strong></td>
                  <td><span className={`admin-data-status status-${order.paymentStatus.toLowerCase()}`}>{order.paymentStatus}</span></td>
                  <td><span className="admin-category-pill">{order.orderStatus}</span></td>
                  <td>{new Date(order.createdAt).toLocaleDateString()}</td>
                  <td><div className="admin-row-actions"><button type="button" onClick={() => { setEditingOrder(order); setDialogOpen(true); }}>Edit</button><button type="button" aria-label={`Delete ${order.orderNumber}`} onClick={() => deleteOrder(order)}>Delete</button></div></td>
                </tr>
              ))}
              {!filteredOrders.length && <tr><td colSpan="7"><div className="admin-no-results"><ShoppingBag size={23} /><b>{orders.length ? "No matching orders" : "No orders yet"}</b><span>{orders.length ? "Change your search or status filter." : "Use Add order to enter an owner-managed order."}</span></div></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      {dialogOpen && <OrderDialog key={editingOrder?.id || "new-order"} order={editingOrder} products={products} onClose={() => { setDialogOpen(false); setEditingOrder(null); }} onSave={saveOrder} />}
    </section>
  );
}

export function CustomersManager({ customers }) {
  const [query, setQuery] = useState("");
  const filtered = customers.map((customer) => ({
    ...customer,
    key: (customer.email || customer.phone || customer.name).toLowerCase(),
  })).filter((customer) =>
    `${customer.name} ${customer.email} ${customer.registered ? "registered" : "order only"}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <section className="admin-data-page">
      <div className="admin-page-heading">
        <div><span className="admin-overline">CUSTOMER DIRECTORY</span><h1>Customers<span>.</span></h1><p>Registered accounts and customers from recorded orders.</p></div>
      </div>
      <section className="admin-panel admin-data-panel">
        <div className="admin-products-toolbar">
          <label className="admin-search"><Search size={18} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name or email..." aria-label="Search customers" /></label>
          <span className="admin-results-count">{filtered.length} customers</span>
        </div>
        <div className="admin-table-scroll">
          <table className="admin-product-table">
            <thead><tr><th>CUSTOMER</th><th>EMAIL</th><th>PHONE</th><th>BIRTH DATE</th><th>ACCOUNT</th><th>JOINED</th><th>LAST SIGN-IN</th><th>ORDERS</th><th>PAID TOTAL</th></tr></thead>
            <tbody>
              {filtered.map((customer) => (
                <tr key={customer.key}>
                  <td><span className="admin-customer-profile">{customer.avatarUrl ? <img src={customer.avatarUrl} alt="" /> : <i>{customer.name.slice(0, 1).toUpperCase()}</i>}<strong>{customer.name}</strong></span></td>
                  <td><span className="admin-customer-contact">{customer.email || "—"}</span></td>
                  <td>{customer.phone || "—"}</td>
                  <td>{customer.dateOfBirth ? new Date(`${customer.dateOfBirth}T00:00:00`).toLocaleDateString() : "—"}</td>
                  <td><span className="admin-category-pill">{customer.registered ? "Registered" : "Order only"}</span></td>
                  <td>{customer.createdAt ? new Date(customer.createdAt).toLocaleDateString() : "—"}</td>
                  <td>{customer.lastLoginAt ? new Date(customer.lastLoginAt).toLocaleDateString() : "—"}</td>
                  <td>{customer.orderCount}</td>
                  <td><strong>{inr(customer.spend)}</strong></td>
                </tr>
              ))}
              {!filtered.length && <tr><td colSpan="9"><div className="admin-no-results"><Eye size={23} /><b>No customer records yet</b><span>Registered users and customers from orders will appear here.</span></div></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}

export function CategoriesManager({ categories, products, onCategoriesChange }) {
  const [categoryName, setCategoryName] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const addCategory = async (event) => {
    event.preventDefault();
    const name = categoryName.trim();
    if (!name) return;
    if (categories.some((category) => category.toLowerCase() === name.toLowerCase())) {
      setError("That category already exists.");
      return;
    }
    try {
      await onCategoriesChange([...categories, name].sort((a, b) => a.localeCompare(b)));
    } catch (saveError) {
      setError(saveError.message || "The category could not be saved.");
      return;
    }
    setCategoryName("");
    setError("");
    setNotice("Category added.");
  };

  const deleteCategory = async (category) => {
    const usageCount = products.filter((product) => product.category === category).length;
    if (usageCount) {
      setNotice(`Move ${usageCount} product${usageCount === 1 ? "" : "s"} out of ${category} before deleting it.`);
      return;
    }
    if (!window.confirm(`Delete the ${category} category?`)) return;
    try {
      await onCategoriesChange(categories.filter((item) => item !== category));
      setNotice("Category deleted.");
    } catch (saveError) {
      setNotice(`Category could not be deleted: ${saveError.message}`);
    }
  };

  return (
    <section className="admin-data-page">
      <div className="admin-page-heading">
        <div><span className="admin-overline">PRODUCT ORGANIZATION</span><h1>Categories<span>.</span></h1><p>Manage the categories available to products.</p></div>
      </div>
      <div className="admin-local-note"><CircleAlert size={18} /><span>Categories are saved in the backend. Categories assigned to products cannot be deleted until those products are moved.</span></div>
      {notice && <div className="admin-notice" role="status">{notice}<button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={17} /></button></div>}
      <section className="admin-panel admin-category-manager">
        <form className="admin-category-form" onSubmit={addCategory}>
          <label htmlFor="admin-category-name">New category</label>
          <input id="admin-category-name" value={categoryName} onChange={(event) => { setCategoryName(event.target.value); setError(""); }} maxLength="50" placeholder="For example, Festive Wear" required />
          <button className="admin-primary-button" type="submit"><Plus size={18} /> Add category</button>
        </form>
        {error && <p className="admin-form-error" role="alert">{error}</p>}
        <div className="admin-category-list">
          {categories.map((category) => {
            const count = products.filter((product) => product.category === category).length;
            return (
              <div className="admin-category-row" key={category}>
                <span><strong>{category}</strong><small>{count} {count === 1 ? "product" : "products"}</small></span>
                <button type="button" className="admin-category-delete" onClick={() => deleteCategory(category)} aria-label={`Delete ${category} category`} disabled={count > 0}><Trash2 size={18} /> Delete</button>
              </div>
            );
          })}
        </div>
      </section>
    </section>
  );
}

export function CustomerRequestsManager({ requests, onSave }) {
  const [values, setValues] = useState({});
  const [notice, setNotice] = useState("");
  const update = (id, patch) => setValues((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  const save = async (item) => {
    try {
      await onSave(item.id, {
        status: values[item.id]?.status || item.status,
        adminNote: values[item.id]?.adminNote ?? item.adminNote,
      });
      setNotice(`Request for ${item.orderNumber} updated.`);
    } catch (error) {
      setNotice(`Request could not be updated: ${error.message}`);
    }
  };
  return (
    <section className="admin-data-page">
      <div className="admin-page-heading"><div><span className="admin-overline">AFTER-SALES</span><h1>Returns &amp; exchanges<span>.</span></h1><p>Review and update customer requests. Status changes notify the customer.</p></div></div>
      {notice && <div className="admin-notice" role="status">{notice}<button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={17} /></button></div>}
      <section className="admin-panel admin-data-panel"><div className="admin-table-scroll">
        <table className="admin-product-table"><thead><tr><th>ORDER / CUSTOMER</th><th>REQUEST</th><th>REASON</th><th>STATUS / STORE NOTE</th><th></th></tr></thead>
          <tbody>{requests.map((item) => <tr key={item.id}>
            <td><strong>{item.orderNumber}</strong><small className="admin-order-customer">{item.customerName} · {item.customerEmail}</small></td>
            <td>{item.type}</td><td>{item.reason}</td>
            <td><select value={values[item.id]?.status || item.status} onChange={(event) => update(item.id, { status: event.target.value })}>
              {["Requested", "Approved", "Rejected", "In transit", "Completed"].map((status) => <option key={status}>{status}</option>)}
            </select><input aria-label="Store note" placeholder="Store note" value={values[item.id]?.adminNote ?? item.adminNote} onChange={(event) => update(item.id, { adminNote: event.target.value })} maxLength="1000" /></td>
            <td><button className="admin-row-action-button" type="button" onClick={() => save(item)}>Save</button></td>
          </tr>)}
          {!requests.length && <tr><td colSpan="5"><div className="admin-no-results"><RotateCcw size={23} /><b>No return requests</b><span>Customer return and exchange requests will appear here.</span></div></td></tr>}
          </tbody>
        </table>
      </div></section>
    </section>
  );
}

export function SupportTicketsManager({ tickets, onSave }) {
  const [values, setValues] = useState({});
  const [notice, setNotice] = useState("");
  const update = (id, patch) => setValues((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  const save = async (ticket) => {
    try {
      await onSave(ticket.id, {
        status: values[ticket.id]?.status || ticket.status,
        adminReply: values[ticket.id]?.adminReply ?? ticket.adminReply,
      });
      setNotice(`Ticket #${ticket.id} updated.`);
    } catch (error) {
      setNotice(`Ticket could not be updated: ${error.message}`);
    }
  };
  return (
    <section className="admin-data-page">
      <div className="admin-page-heading"><div><span className="admin-overline">CUSTOMER CARE</span><h1>Support tickets<span>.</span></h1><p>Respond to customer questions and update ticket status.</p></div></div>
      {notice && <div className="admin-notice" role="status">{notice}<button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={17} /></button></div>}
      <section className="admin-panel admin-data-panel"><div className="admin-table-scroll">
        <table className="admin-product-table"><thead><tr><th>CUSTOMER</th><th>MESSAGE</th><th>STATUS / REPLY</th><th></th></tr></thead><tbody>
          {tickets.map((ticket) => <tr key={ticket.id}>
            <td><strong>#{ticket.id} · {ticket.customerName}</strong><small className="admin-order-customer">{ticket.customerEmail}</small></td>
            <td><strong>{ticket.subject}</strong><small className="admin-order-product">{ticket.message}</small></td>
            <td><select value={values[ticket.id]?.status || ticket.status} onChange={(event) => update(ticket.id, { status: event.target.value })}>
              {["Open", "In progress", "Resolved", "Closed"].map((status) => <option key={status}>{status}</option>)}
            </select><textarea aria-label="Reply to customer" placeholder="Reply to customer" value={values[ticket.id]?.adminReply ?? ticket.adminReply} onChange={(event) => update(ticket.id, { adminReply: event.target.value })} maxLength="3000" /></td>
            <td><button className="admin-row-action-button" type="button" onClick={() => save(ticket)}>Save</button></td>
          </tr>)}
          {!tickets.length && <tr><td colSpan="4"><div className="admin-no-results"><LifeBuoy size={23} /><b>No support tickets</b><span>Customer support requests will appear here.</span></div></td></tr>}
        </tbody></table>
      </div></section>
    </section>
  );
}

const EMPTY_COUPON = {
  code: "",
  description: "",
  discountType: "percent",
  discountValue: "",
  minimumOrder: 0,
  startsAt: "",
  expiresAt: "",
  maxUses: "",
  active: true,
};

export function CouponsManager({ coupons, onSave, onDelete }) {
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const details = {
      code: String(form.get("code") || "").trim(),
      description: String(form.get("description") || "").trim(),
      discountType: String(form.get("discountType") || "percent"),
      discountValue: Number(form.get("discountValue")),
      minimumOrder: Number(form.get("minimumOrder") || 0),
      startsAt: String(form.get("startsAt") || ""),
      expiresAt: String(form.get("expiresAt") || ""),
      maxUses: String(form.get("maxUses") || ""),
      active: form.get("active") === "on",
    };
    setSaving(true);
    setError("");
    try {
      await onSave(details, editing?.id);
      setEditing(null);
      setNotice("Coupon saved.");
    } catch (saveError) {
      setError(saveError.message || "Coupon could not be saved.");
    } finally {
      setSaving(false);
    }
  };
  const edit = (coupon) => setEditing({
    ...coupon,
    startsAt: coupon.startsAt?.slice(0, 10) || "",
    expiresAt: coupon.expiresAt?.slice(0, 10) || "",
  });
  return (
    <section className="admin-data-page">
      <div className="admin-page-heading"><div><span className="admin-overline">STORE PROMOTIONS</span><h1>Coupons &amp; offers<span>.</span></h1><p>Active offers appear in customer accounts and are validated at Razorpay checkout.</p></div></div>
      {notice && <div className="admin-notice" role="status">{notice}<button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={17} /></button></div>}
      <section className="admin-panel admin-category-manager">
        <form className="admin-coupon-form" key={editing?.id || "new-coupon"} onSubmit={submit}>
          <h2>{editing ? `Edit ${editing.code}` : "Create coupon"}</h2>
          <div className="admin-form-row">
            <label>Coupon code<input name="code" defaultValue={editing?.code || ""} maxLength="32" required /></label>
            <label>Description<input name="description" defaultValue={editing?.description || ""} maxLength="200" required /></label>
          </div>
          <div className="admin-form-row">
            <label>Discount type<select name="discountType" defaultValue={editing?.discountType || EMPTY_COUPON.discountType}><option value="percent">Percent</option><option value="fixed">Fixed amount (₹)</option></select></label>
            <label>Discount value<input name="discountValue" type="number" min="1" defaultValue={editing?.discountValue || ""} required /></label>
            <label>Minimum order (₹)<input name="minimumOrder" type="number" min="0" defaultValue={editing?.minimumOrder ?? 0} /></label>
          </div>
          <div className="admin-form-row">
            <label>Starts<input name="startsAt" type="date" defaultValue={editing?.startsAt || ""} /></label>
            <label>Expires<input name="expiresAt" type="date" defaultValue={editing?.expiresAt || ""} /></label>
            <label>Maximum uses<input name="maxUses" type="number" min="1" defaultValue={editing?.maxUses ?? ""} placeholder="Unlimited" /></label>
          </div>
          <label className="admin-coupon-active"><input name="active" type="checkbox" defaultChecked={editing?.active ?? true} /> Active</label>
          {error && <p className="admin-form-error" role="alert">{error}</p>}
          <div className="admin-modal-actions"><button type="button" className="admin-secondary-button" onClick={() => setEditing(null)}>Clear</button><button type="submit" className="admin-primary-button" disabled={saving}>{saving ? "Saving..." : editing ? "Save changes" : "Create coupon"}</button></div>
        </form>
      </section>
      <section className="admin-panel admin-data-panel"><div className="admin-table-scroll">
        <table className="admin-product-table"><thead><tr><th>CODE</th><th>OFFER</th><th>MINIMUM</th><th>USAGE</th><th>STATUS</th><th></th></tr></thead><tbody>
          {coupons.map((coupon) => <tr key={coupon.id}>
            <td><strong>{coupon.code}</strong></td><td>{coupon.discountType === "percent" ? `${coupon.discountValue}% off` : `${inr(coupon.discountValue)} off`}<small className="admin-order-product">{coupon.description}</small></td>
            <td>{inr(coupon.minimumOrder)}</td><td>{coupon.usesCount}{coupon.maxUses ? ` / ${coupon.maxUses}` : " / unlimited"}</td><td>{coupon.active ? "Active" : "Disabled"}</td>
            <td><div className="admin-row-actions"><button type="button" onClick={() => edit(coupon)}>Edit</button><button type="button" onClick={async () => {
              if (!window.confirm(`Delete coupon ${coupon.code}?`)) return;
              try { await onDelete(coupon.id); setNotice("Coupon deleted."); } catch (deleteError) { setNotice(`Coupon could not be deleted: ${deleteError.message}`); }
            }}>Delete</button></div></td>
          </tr>)}
          {!coupons.length && <tr><td colSpan="6"><div className="admin-no-results"><Ticket size={23} /><b>No coupons yet</b><span>Create a coupon for customers to use at checkout.</span></div></td></tr>}
        </tbody></table>
      </div></section>
    </section>
  );
}

export function CustomerReviewsManager({ reviews, onSave }) {
  const [notice, setNotice] = useState("");
  const save = async (review, status) => {
    try {
      await onSave(review.id, status);
      setNotice(`Review ${status.toLowerCase()}.`);
    } catch (error) {
      setNotice(`Review could not be updated: ${error.message}`);
    }
  };
  return (
    <section className="admin-data-page">
      <div className="admin-page-heading"><div><span className="admin-overline">CUSTOMER FEEDBACK</span><h1>Product reviews<span>.</span></h1><p>Verified-purchase reviews are synchronized with product pages and customer accounts.</p></div></div>
      {notice && <div className="admin-notice" role="status">{notice}<button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={17} /></button></div>}
      <section className="admin-panel admin-data-panel"><div className="admin-table-scroll">
        <table className="admin-product-table"><thead><tr><th>PRODUCT / ORDER</th><th>CUSTOMER</th><th>REVIEW</th><th>RATING</th><th>STATUS</th><th></th></tr></thead><tbody>
          {reviews.map((review) => <tr key={review.id}>
            <td><strong>{review.productName}</strong><small className="admin-order-product">{review.orderNumber}</small></td>
            <td><strong>{review.customerName}</strong><small className="admin-order-customer">{review.customerEmail}</small></td>
            <td>{review.review}</td><td><span aria-label={`${review.rating} stars`}>{"★".repeat(review.rating)}</span></td>
            <td><select value={review.status} onChange={(event) => save(review, event.target.value)}>
              {["Pending", "Approved", "Rejected"].map((status) => <option key={status}>{status}</option>)}
            </select></td><td><Star size={16} aria-hidden="true" /></td>
          </tr>)}
          {!reviews.length && <tr><td colSpan="6"><div className="admin-no-results"><Star size={23} /><b>No customer reviews yet</b><span>Reviews from delivered customer orders will appear here.</span></div></td></tr>}
        </tbody></table>
      </div></section>
    </section>
  );
}
