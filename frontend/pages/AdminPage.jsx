import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  Boxes,
  Check,
  ChevronRight,
  CircleAlert,
  Images,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MessageSquare,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Shirt,
  Star,
  Store,
  Ticket,
  RotateCcw,
  Users,
  X,
} from "lucide-react";
import logo from "../assets/logo.jpeg";
import { COLORS, inr } from "../data.js";
import CarouselManager from "./CarouselManager.jsx";
import AdminLogin from "./AdminLogin.jsx";
import {
  CategoriesManager,
  CustomersManager,
  CouponsManager,
  CustomerRequestsManager,
  CustomerReviewsManager,
  OrdersManager,
  SupportTicketsManager,
} from "./AdminDataPages.jsx";
import {
  bootstrapAdmin,
  getAdminCustomers,
  getAdminSummary,
  getCurrentOwner,
  getCsrfToken,
  loginOwner,
  logoutOwner,
  saveAdminCategories,
  deleteAdminCoupon,
  getAdminCoupons,
  getAdminCustomerRequests,
  getAdminCustomerReviews,
  getAdminSupportTickets,
  saveAdminOrders,
  saveAdminCoupon,
  saveAdminCustomerRequest,
  saveAdminCustomerReview,
  saveAdminSupportTicket,
} from "../adminApi.js";
import "./AdminPage.css";

const departments = ["Men", "Women", "Kids", "New Born", "Accessories"];

function ProductDialog({ product, categories, onClose, onSave }) {
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    const category = String(form.get("category") || "").trim();
    const price = Number(form.get("price"));
    const mrp = Number(form.get("mrp")) || price;
    const stockValue = String(form.get("stock") || "").trim();

    if (!name || !category || !Number.isFinite(price) || price <= 0) {
      setFormError("Add a product name, category, and valid price to continue.");
      return;
    }
    if (mrp < price) {
      setFormError("The original price must be the same as or higher than the selling price.");
      return;
    }
    if (stockValue && (!Number.isInteger(Number(stockValue)) || Number(stockValue) < 0)) {
      setFormError("Stock must be a whole number greater than or equal to zero.");
      return;
    }

    const image = String(form.get("image") || "").trim();
    const images = { ...product?.images };
    if (image) images.front = image;
    else delete images.front;
    const nextProduct = {
      ...product,
      name,
      type: category,
      category,
      price,
      mrp,
      stock: stockValue ? Number(stockValue) : undefined,
      image: image || undefined,
      images: Object.keys(images).length ? images : undefined,
      color: product?.color || COLORS[0],
      sizes: product?.sizes || ["S", "M", "L", "XL"],
      rating: product?.rating || 0,
      reviews: product?.reviews || 0,
      popularity: product?.popularity || 0,
      description: product?.description || "",
      stockStatus: product?.stockStatus || ["In Stock", "Ready to Ship"],
    };

    setSaving(true);
    try {
      await onSave(nextProduct);
      onClose();
    } catch (error) {
      setFormError(error.message || "The product could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="admin-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="admin-product-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-product-title"
      >
        <div className="admin-modal-heading">
          <div>
            <span className="admin-overline">{product ? "CATALOGUE" : "NEW ARRIVAL"}</span>
            <h2 id="admin-product-title">{product ? "Edit product" : "Add a product"}</h2>
          </div>
          <button type="button" className="admin-icon-button" aria-label="Close dialog" onClick={onClose} disabled={saving}>
            <X size={19} />
          </button>
        </div>
        <form className="admin-product-form" onSubmit={submit}>
          <label>
            Product name
            <input name="name" defaultValue={product?.name || ""} maxLength="100" required autoFocus />
          </label>
          <div className="admin-form-row">
            <label>
              Department
              <select name="category" defaultValue={product?.category || departments[0]}>
                {[...new Set([...departments, ...categories])].map((category) => (
                  <option value={category} key={category}>{category}</option>
                ))}
              </select>
            </label>
            <label>
              Units in stock
              <input name="stock" type="number" min="0" step="1" defaultValue={product?.stock ?? ""} placeholder="Not tracked" />
            </label>
          </div>
          <div className="admin-form-row">
            <label>
              Selling price (₹)
              <input name="price" type="number" min="1" step="1" defaultValue={product?.price || ""} required />
            </label>
            <label>
              Original price (₹)
              <input name="mrp" type="number" min="1" step="1" defaultValue={product?.mrp || ""} />
            </label>
          </div>
          <label>
            Product image URL <span className="admin-label-optional">Optional</span>
            <input name="image" type="url" defaultValue={product?.image || ""} placeholder="https://…" />
          </label>
          {formError && <p className="admin-form-error" role="alert">{formError}</p>}
          <div className="admin-modal-actions">
            <button type="button" className="admin-secondary-button" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="admin-primary-button" disabled={saving}>
              <Check size={16} /> {saving ? "Saving..." : product ? "Save changes" : "Add to catalogue"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function exportProducts(products) {
  const rows = [
    ["Product", "Department", "Price (INR)", "Original price (INR)", "Stock"],
    ...products.map((product) => [
      product.name,
      product.category,
      product.price,
      product.mrp,
      product.stock ?? "",
    ]),
  ];
  const csv = rows
    .map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\r\n");
  const downloadUrl = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = "raja-garments-catalogue.csv";
  link.click();
  URL.revokeObjectURL(downloadUrl);
}

export default function AdminPage({
  products,
  onProductsChange,
  carouselSlides,
  onCarouselSlidesChange,
  onProductsLoaded,
  onCarouselLoaded,
  go,
}) {
  const [activeView, setActiveView] = useState("overview");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All departments");
  const [editingProduct, setEditingProduct] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [ownerId, setOwnerId] = useState("");
  const [authError, setAuthError] = useState("");
  const [managedCategories, setManagedCategories] = useState(() =>
    [...new Set(["Men", "Women", "Kids", "New Born", "Accessories", ...products.map((product) => product.category).filter(Boolean)])].sort(),
  );
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [summary, setSummary] = useState(null);
  const [customerRequests, setCustomerRequests] = useState([]);
  const [customerReviews, setCustomerReviews] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const initializationStarted = useRef(false);

  const applyAdminData = (data) => {
    setManagedCategories(data.categories);
    setOrders(data.orders);
    setCustomers(data.customers || []);
    setSummary(data.summary);
    onProductsLoaded(data.products);
    onCarouselLoaded(data.carousel);
  };

  const getBootstrapData = () => ({
    products,
    categories: managedCategories,
    carousel: carouselSlides.map(({ imageBlob, ...slide }) => slide),
  });

  const initializeAdmin = async () => {
    await getCsrfToken();
    const owner = await getCurrentOwner();
    if (!owner.authenticated) return;
    setAuthenticated(true);
    setOwnerId(owner.userId);
    const data = await bootstrapAdmin(getBootstrapData());
    applyAdminData(data);
  };

  useEffect(() => {
    if (initializationStarted.current) return;
    initializationStarted.current = true;
    initializeAdmin().catch((error) => {
      console.error("Could not initialize the admin session.", error);
      setAuthError(error.message || "Could not connect to the admin backend.");
      setNotice(`Admin data could not be loaded: ${error.message}`);
    });
  }, []);

  const signIn = async (credentials) => {
    await getCsrfToken();
    const owner = await loginOwner(credentials);
    setAuthenticated(true);
    setOwnerId(owner.userId);
    setAuthError("");
    try {
      const data = await bootstrapAdmin(getBootstrapData());
      applyAdminData(data);
    } catch (error) {
      setNotice(`Signed in, but admin data could not be loaded: ${error.message}`);
    }
  };

  const categories = useMemo(
    () => [...new Set([...managedCategories, ...products.map((product) => product.category).filter(Boolean)])].sort(),
    [managedCategories, products],
  );
  const filteredProducts = useMemo(() => {
    const term = query.trim().toLowerCase();
    return products.filter((product) => (
      (categoryFilter === "All departments" || product.category === categoryFilter) &&
      (!term || `${product.name} ${product.category}`.toLowerCase().includes(term))
    ));
  }, [categoryFilter, products, query]);
  const departmentCounts = categories.map((name) => ({
    name,
    count: products.filter((product) => product.category === name).length,
  }));
  const maxDepartmentCount = Math.max(1, ...departmentCounts.map((department) => department.count));
  const trackedUnits = summary?.inventoryUnits ?? products.reduce(
    (total, product) => total + (Number.isInteger(product.stock) ? product.stock : 0),
    0,
  );
  const lowStockCount = summary?.lowStockCount ?? products.filter(
    (product) => Number.isInteger(product.stock) && product.stock <= 5,
  ).length;
  const paidSales = summary?.paidSales ?? 0;
  const customerCount = summary?.customerCount ?? customers.length;

  const saveProduct = async (nextProduct) => {
    const updated = editingProduct
      ? products.map((product) => product.id === editingProduct.id ? nextProduct : product)
      : [...products, { ...nextProduct, id: Math.max(0, ...products.map((product) => product.id)) + 1 }];
    const saved = await onProductsChange(updated);
    setNotice(editingProduct ? "Product details saved." : "Product added to the catalogue.");
    setEditingProduct(null);
    try {
      setSummary(await getAdminSummary());
    } catch (error) {
      setNotice(`Product saved, but dashboard totals could not refresh: ${error.message}`);
    }
    return saved;
  };
  const saveOrders = async (nextOrders) => {
    const saved = await saveAdminOrders(nextOrders);
    setOrders(saved);
    try {
      const [nextSummary, nextCustomers] = await Promise.all([getAdminSummary(), getAdminCustomers()]);
      setSummary(nextSummary);
      setCustomers(nextCustomers);
    } catch (error) {
      setNotice(`Order saved, but dashboard data could not refresh: ${error.message}`);
    }
    return saved;
  };
  const saveCategories = async (nextCategories) => {
    const saved = await saveAdminCategories(nextCategories);
    setManagedCategories(saved);
    try {
      setSummary(await getAdminSummary());
    } catch (error) {
      setNotice(`Category saved, but dashboard totals could not refresh: ${error.message}`);
    }
    return saved;
  };
  const openAdminView = (view) => {
    setActiveView(view);
    setNotice("");
    if (view === "customers") {
      getAdminCustomers()
        .then(setCustomers)
        .catch((error) => setNotice(`Customer data could not be refreshed: ${error.message}`));
    }
    if (view === "returns") {
      getAdminCustomerRequests()
        .then(setCustomerRequests)
        .catch((error) => setNotice(`Return requests could not be refreshed: ${error.message}`));
    }
    if (view === "support") {
      getAdminSupportTickets()
        .then(setSupportTickets)
        .catch((error) => setNotice(`Support tickets could not be refreshed: ${error.message}`));
    }
    if (view === "reviews") {
      getAdminCustomerReviews()
        .then(setCustomerReviews)
        .catch((error) => setNotice(`Reviews could not be refreshed: ${error.message}`));
    }
    if (view === "coupons") {
      getAdminCoupons()
        .then(setCoupons)
        .catch((error) => setNotice(`Coupons could not be refreshed: ${error.message}`));
    }
  };

  const updateCustomerRequest = async (id, details) => {
    const saved = await saveAdminCustomerRequest(id, details);
    setCustomerRequests((items) => items.map((item) => item.id === id ? saved : item));
    return saved;
  };
  const updateSupportTicket = async (id, details) => {
    const saved = await saveAdminSupportTicket(id, details);
    setSupportTickets((items) => items.map((item) => item.id === id ? saved : item));
    return saved;
  };
  const updateCustomerReview = async (id, status) => {
    const saved = await saveAdminCustomerReview(id, status);
    setCustomerReviews((items) => items.map((item) => item.id === id ? saved : item));
    return saved;
  };
  const saveCouponRecord = async (coupon, id) => {
    const saved = await saveAdminCoupon(coupon, id);
    setCoupons((items) => id ? items.map((item) => item.id === id ? saved : item) : [saved, ...items]);
    return saved;
  };
  const removeCouponRecord = async (id) => {
    await deleteAdminCoupon(id);
    setCoupons((items) => items.filter((item) => item.id !== id));
  };

  const removeProduct = async (product) => {
    if (products.length <= 1) {
      setNotice("Keep at least one product in the catalogue.");
      return;
    }
    if (!window.confirm(`Remove "${product.name}" from the catalogue?`)) return;
    try {
      await onProductsChange(products.filter((item) => item.id !== product.id));
      setNotice("Product removed from the catalogue.");
    } catch (error) {
      setNotice(`Product could not be removed: ${error.message}`);
      return;
    }
    try {
      setSummary(await getAdminSummary());
    } catch (error) {
      setNotice(`Product removed, but dashboard totals could not refresh: ${error.message}`);
    }
  };

  const openNewProduct = () => {
    setEditingProduct(null);
    setDialogOpen(true);
  };
  const openEditProduct = (product) => {
    setEditingProduct(product);
    setDialogOpen(true);
  };

  const sidebarItems = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "products", label: "Products", icon: Shirt, count: products.length },
    { id: "categories", label: "Categories", icon: Boxes, count: categories.length },
    { id: "carousel", label: "Homepage carousel", icon: Images, count: `${carouselSlides.length}/8` },
    { id: "orders", label: "Orders", icon: ShoppingBag, count: orders.length },
    { id: "customers", label: "Customers", icon: Users, count: customerCount },
    { id: "returns", label: "Returns & exchanges", icon: RotateCcw, count: customerRequests.length },
    { id: "reviews", label: "Product reviews", icon: Star, count: customerReviews.length },
    { id: "support", label: "Support tickets", icon: MessageSquare, count: supportTickets.length },
    { id: "coupons", label: "Coupons & offers", icon: Ticket, count: coupons.length },
  ];

  if (!authenticated) {
    return <AdminLogin onLogin={signIn} initialError={authError} />;
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <button className="admin-brand" type="button" onClick={() => go("/")}>
          <img src={logo} alt="" />
          <span><strong>RAJA GARMENTS</strong><small>STORE ADMIN</small></span>
        </button>
        <span className="admin-nav-caption">WORKSPACE</span>
        <nav className="admin-nav" aria-label="Admin navigation">
          {sidebarItems.map(({ id, label, icon: Icon, count }) => (
            <button
              className={`admin-nav-item${activeView === id ? " is-active" : ""}`}
              type="button"
              onClick={() => openAdminView(id)}
              aria-current={activeView === id ? "page" : undefined}
              key={id}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {count !== undefined && <small>{count}</small>}
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-help-card">
            <span className="admin-help-icon"><LifeBuoy size={17} /></span>
            <strong>Need a hand?</strong>
            <p>Catalogue and owner-managed records are saved to the backend database.</p>
          </div>
          <button className="admin-back-link" type="button" onClick={() => go("/")}>
            <ArrowLeft size={16} /> Back to storefront
          </button>
          <span className="admin-sidebar-version">RAJA GARMENTS · {new Date().getFullYear()}</span>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="admin-breadcrumb"><Store size={15} /><span>Store</span><ChevronRight size={14} /><strong>Admin</strong></div>
          <div className="admin-topbar-actions">
            <span className="admin-local-badge"><span /> Backend connected</span>
            <button className="admin-store-button" type="button" onClick={() => go("/")}>
              View store <ArrowUpRight size={15} />
            </button>
            <button className="admin-logout-button" type="button" onClick={async () => {
              try {
                await logoutOwner();
                setAuthenticated(false);
                setOwnerId("");
              } catch (error) {
                setNotice(`Could not sign out: ${error.message}`);
              }
            }}>
              <LogOut size={17} /> Sign out {ownerId && <span className="admin-owner-id">({ownerId})</span>}
            </button>
          </div>
        </header>

        <div className="admin-content">
          {notice && (
            <div className="admin-notice" role="status">
              <Check size={16} /> {notice}
              <button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={15} /></button>
            </div>
          )}

          {activeView === "overview" && (
            <>
              <div className="admin-page-heading">
                <div>
                  <span className="admin-overline">YOUR STORE AT A GLANCE</span>
                  <h1>Good day, Admin<span>.</span></h1>
                  <p>Here’s what’s happening with your Raja Garments store.</p>
                </div>
                <button className="admin-primary-button" type="button" onClick={openNewProduct}>
                  <Plus size={17} /> Add product
                </button>
              </div>
              <div className="admin-local-note">
                <CircleAlert size={16} />
                <span>Customer profiles, requests, coupons and order statuses are synchronized through the Raja Garments backend.</span>
              </div>

              <section className="admin-stat-grid" aria-label="Store summary">
                <article className="admin-stat-card">
                  <div className="admin-stat-top"><span>CATALOGUE</span><i><Package size={17} /></i></div>
                  <strong>{products.length}</strong><small>Products in store</small>
                  <div className="admin-stat-foot"><span>Across {categories.length} departments</span></div>
                </article>
                <article className="admin-stat-card">
                  <div className="admin-stat-top"><span>ORDERS</span><i><ShoppingBag size={17} /></i></div>
                  <strong>{orders.length}</strong><small>Manual order records</small>
                  <div className="admin-stat-foot"><span>Owner-managed on this device</span></div>
                </article>
                <article className="admin-stat-card">
                  <div className="admin-stat-top"><span>INVENTORY</span><i><Shirt size={17} /></i></div>
                  <strong>{trackedUnits.toLocaleString("en-IN")}</strong><small>Units tracked</small>
                  <div className="admin-stat-foot"><span>{lowStockCount} products low or out of stock</span></div>
                </article>
                <article className="admin-stat-card">
                  <div className="admin-stat-top"><span>CUSTOMERS</span><i><Users size={17} /></i></div>
                  <strong>{customerCount}</strong><small>Registered and order contacts</small>
                  <div className="admin-stat-foot"><span>Customer contact records</span></div>
                </article>
                <article className="admin-stat-card">
                  <div className="admin-stat-top"><span>SALES</span><i><ShoppingBag size={17} /></i></div>
                  <strong>{inr(paidSales)}</strong><small>Marked paid</small>
                  <div className="admin-stat-foot"><span>Calculated from recorded payments</span></div>
                </article>
              </section>

              <section className="admin-overview-grid">
                <article className="admin-panel admin-department-panel">
                  <div className="admin-panel-heading">
                    <div><h2>Collection mix</h2><p>Products by department</p></div>
                    <button className="admin-text-button" type="button" onClick={() => setActiveView("categories")}>Manage categories <ChevronRight size={15} /></button>
                  </div>
                  <div className="admin-department-list">
                    {departmentCounts.map(({ name, count }) => (
                      <div className="admin-department-row" key={name}>
                        <div className="admin-department-label"><span>{name}</span><b>{count}</b></div>
                        <div className="admin-progress-track"><span style={{ width: `${(count / maxDepartmentCount) * 100}%` }} /></div>
                      </div>
                    ))}
                  </div>
                </article>

                <article className="admin-panel admin-stock-panel">
                  <div className="admin-panel-heading">
                    <div><h2>Stock attention</h2><p>Products with 5 units or fewer</p></div>
                    <span className="admin-alert-count">{lowStockCount}</span>
                  </div>
                  {lowStockCount ? (
                    <ul className="admin-low-stock-list">
                      {products.filter((product) => Number.isInteger(product.stock) && product.stock <= 5).slice(0, 4).map((product) => (
                        <li key={product.id}>
                          <span className="admin-stock-initial">{product.name.slice(0, 1)}</span>
                          <span className="admin-low-stock-name"><b>{product.name}</b><small>{product.category}</small></span>
                          <strong>{product.stock} left</strong>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="admin-stock-empty"><Package size={25} /><p>No low-stock products</p><span>Set stock levels when editing a product.</span></div>
                  )}
                  <button className="admin-panel-link" type="button" onClick={() => setActiveView("products")}>Manage inventory <ArrowUpRight size={15} /></button>
                </article>
              </section>

              <section className="admin-panel admin-recent-panel">
                <div className="admin-panel-heading">
                  <div><h2>Recently added</h2><p>Your latest catalogue additions</p></div>
                  <button className="admin-text-button" type="button" onClick={() => setActiveView("products")}>All products <ChevronRight size={15} /></button>
                </div>
                <div className="admin-recent-products">
                  {[...products].sort((a, b) => b.id - a.id).slice(0, 4).map((product) => (
                    <button type="button" className="admin-recent-product" key={product.id} onClick={() => { openEditProduct(product); }}>
                      <span className="admin-mini-product-image">{product.image ? <img src={product.image} alt="" /> : <Shirt size={19} />}</span>
                      <span><b>{product.name}</b><small>{product.category}</small></span>
                      <strong>{inr(product.price)}</strong>
                    </button>
                  ))}
                  {!products.length && <p className="admin-empty-copy">Your catalogue is empty. Add a product to get started.</p>}
                </div>
              </section>
            </>
          )}

          {activeView === "products" && (
            <>
              <div className="admin-page-heading">
                <div>
                  <span className="admin-overline">YOUR COLLECTION</span>
                  <h1>Products<span>.</span></h1>
                  <p>Manage your styles, pricing, and stock levels.</p>
                </div>
                <div className="admin-heading-actions">
                  <button className="admin-secondary-button" type="button" onClick={() => exportProducts(products)} disabled={!products.length}>
                    <ArrowDownToLine size={16} /> Export CSV
                  </button>
                  <button className="admin-primary-button" type="button" onClick={openNewProduct}>
                    <Plus size={17} /> Add product
                  </button>
                </div>
              </div>
              <section className="admin-panel admin-products-panel">
                <div className="admin-products-toolbar">
                  <label className="admin-search">
                    <Search size={17} />
                    <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products..." aria-label="Search products" />
                  </label>
                  <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} aria-label="Filter by department">
                    <option>All departments</option>
                    {categories.map((category) => <option key={category}>{category}</option>)}
                  </select>
                  <span className="admin-results-count">{filteredProducts.length} of {products.length} products</span>
                </div>
                <div className="admin-table-scroll">
                  <table className="admin-product-table">
                    <thead><tr><th>PRODUCT</th><th>DEPARTMENT</th><th>PRICE</th><th>STOCK</th><th><span className="admin-visually-hidden">Actions</span></th></tr></thead>
                    <tbody>
                      {filteredProducts.map((product) => (
                        <tr key={product.id}>
                          <td>
                            <div className="admin-table-product">
                              <span className="admin-table-image">{product.image ? <img src={product.image} alt="" /> : <Shirt size={19} />}</span>
                              <span><b>{product.name}</b><small>RG-{String(product.id).padStart(4, "0")}</small></span>
                            </div>
                          </td>
                          <td><span className="admin-category-pill">{product.category}</span></td>
                          <td><strong>{inr(product.price)}</strong>{product.mrp > product.price && <small className="admin-table-mrp">{inr(product.mrp)}</small>}</td>
                          <td>
                            {Number.isInteger(product.stock) ? (
                              <span className={`admin-stock-status${product.stock <= 5 ? " is-low" : ""}`}>
                                <i /> {product.stock === 0 ? "Out of stock" : `${product.stock} in stock`}
                              </span>
                            ) : <span className="admin-stock-untracked">Not tracked</span>}
                          </td>
                          <td>
                            <div className="admin-row-actions">
                              <button type="button" onClick={() => openEditProduct(product)}>Edit</button>
                              <button type="button" onClick={() => removeProduct(product)} aria-label={`Remove ${product.name}`}>Remove</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {!filteredProducts.length && (
                        <tr><td colSpan="5"><div className="admin-no-results"><Search size={21} /><b>No products found</b><span>Try another search or department.</span></div></td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
              <p className="admin-catalogue-footnote"><CircleAlert size={15} /> When stock is tracked, checkout checks availability and deducts stock after a confirmed payment.</p>
            </>
          )}

          {activeView === "orders" && <OrdersManager orders={orders} products={products} onOrdersChange={saveOrders} />}

          {activeView === "customers" && <CustomersManager customers={customers} />}
          {activeView === "returns" && <CustomerRequestsManager requests={customerRequests} onSave={updateCustomerRequest} />}
          {activeView === "reviews" && <CustomerReviewsManager reviews={customerReviews} onSave={updateCustomerReview} />}
          {activeView === "support" && <SupportTicketsManager tickets={supportTickets} onSave={updateSupportTicket} />}
          {activeView === "coupons" && <CouponsManager coupons={coupons} onSave={saveCouponRecord} onDelete={removeCouponRecord} />}

          {activeView === "categories" && (
            <CategoriesManager
              categories={categories}
              products={products}
              onCategoriesChange={saveCategories}
            />
          )}

          {activeView === "carousel" && (
            <CarouselManager
              slides={carouselSlides}
              onSlidesChange={onCarouselSlidesChange}
            />
          )}
        </div>
      </main>

      {dialogOpen && (
        <ProductDialog
          product={editingProduct}
          categories={categories}
          onClose={() => { setDialogOpen(false); setEditingProduct(null); }}
          onSave={saveProduct}
        />
      )}
    </div>
  );
}
