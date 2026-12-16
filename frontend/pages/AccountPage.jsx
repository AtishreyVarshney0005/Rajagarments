import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  CalendarDays,
  Camera,
  Check,
  ChevronRight,
  CreditCard,
  CircleX,
  Download,
  Eye,
  Heart,
  LockKeyhole,
  LogOut,
  MapPin,
  MessageSquare,
  Package,
  Pencil,
  RefreshCw,
  RotateCcw,
  Ticket,
  Trash2,
  UserRound,
} from "lucide-react";
import { inr, paymentStatusLabel } from "../data.js";
import {
  changeCustomerPassword,
  cancelCustomerOrder,
  createCustomerRequest,
  createCustomerTicket,
  deleteCustomerAvatar,
  deleteCustomerAddress,
  getCustomerAccountData,
  markCustomerNotificationRead,
  saveCustomerAddress,
  saveCustomerWishlist,
  submitCustomerReview,
  uploadCustomerAvatar,
  updateCustomerProfile,
} from "../adminApi.js";
import "./AccountPage.css";

const sections = [
  { id: "profile", label: "My Profile", icon: UserRound },
  { id: "orders", label: "My Orders", icon: Package },
  { id: "wishlist", label: "My Wishlist", icon: Heart },
  { id: "addresses", label: "My Addresses", icon: MapPin },
  { id: "payments", label: "Payment History", icon: CreditCard },
  { id: "returns", label: "Returns & Exchanges", icon: RotateCcw },
  { id: "coupons", label: "Coupons & Offers", icon: Ticket },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "recent", label: "Recently Viewed", icon: Eye },
  { id: "reviews", label: "Product Reviews", icon: Heart },
  { id: "feedback", label: "Store Feedback", icon: MessageSquare },
  { id: "support", label: "Help & Support", icon: Bell },
];

function formatDate(value) {
  return value
    ? new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
    : "—";
}

function formatExpectedDeliveryDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return "";
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return "";
  return formatDate(date);
}

function dateInputValue(value = new Date()) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function Status({ children }) {
  return <span className="account-status">{children}</span>;
}

const orderProgressSteps = [
  { status: "New", label: "Order placed", message: "Your order has been received." },
  { status: "Processing", label: "Processing", message: "Your order is being prepared." },
  { status: "Shipped", label: "On the way", message: "Your order is on its way." },
  { status: "Delivered", label: "Delivered", message: "Your order has been delivered. We hope you enjoy it." },
];

function OrderTracking({ order }) {
  if (order.orderStatus === "Cancelled") {
    return (
      <div className="account-order-cancelled" role="status">
        <CircleX size={20} aria-hidden="true" />
        <div><strong>Order cancelled</strong><p>This order will not be delivered.</p></div>
      </div>
    );
  }

  const currentStep = Math.max(0, orderProgressSteps.findIndex((step) => step.status === order.orderStatus));
  const expectedDelivery = formatExpectedDeliveryDate(order.expectedDeliveryDate);

  return (
    <div className="account-order-tracking" role="group" aria-label={`Delivery progress: ${order.orderStatus}`}>
      <ol className="account-order-tracking-steps">
        {orderProgressSteps.map((step, index) => (
          <li
            className={`${index < currentStep ? "is-complete" : ""} ${index === currentStep ? "is-current" : ""}`.trim()}
            aria-current={index === currentStep ? "step" : undefined}
            key={step.status}
          >
            <span className="account-order-step-marker">{index < currentStep ? <Check size={14} aria-hidden="true" /> : index + 1}</span>
            <span className="account-order-step-label">{step.label}</span>
          </li>
        ))}
      </ol>
      <p className="account-order-tracking-message"><strong>{orderProgressSteps[currentStep].label}:</strong> {orderProgressSteps[currentStep].message}</p>
      {order.orderStatus !== "Delivered" && (
        <p className="account-order-expected-delivery">
          <CalendarDays size={15} aria-hidden="true" />
          <span>{expectedDelivery
            ? <><strong>Expected delivery:</strong> {expectedDelivery}</>
            : <strong>Expected delivery date to be confirmed by the store.</strong>}</span>
        </p>
      )}
    </div>
  );
}

function ProductRows({ products, go, emptyLabel }) {
  if (!products?.length) return <p className="account-empty">{emptyLabel}</p>;
  return (
    <div className="account-product-list">
      {products.map((product) => (
        <button type="button" className="account-product-row" key={product.id} onClick={() => go(`/products/${product.id}`)}>
          <img src={product.image} alt="" loading="lazy" />
          <span><strong>{product.name}</strong><small>{product.category} · {inr(product.price)}</small></span>
          <span aria-hidden="true">→</span>
        </button>
      ))}
    </div>
  );
}

function LoginForm({ isSignup, setIsSignup, onLogin, onSignup }) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    const form = new FormData(event.currentTarget);
    const credentials = {
      email: String(form.get("email") || "").trim(),
      password: String(form.get("password") || ""),
    };
    try {
      if (isSignup) {
        await onSignup({
          ...credentials,
          name: String(form.get("name") || "").trim(),
          phone: String(form.get("phone") || "").trim(),
        });
      } else {
        await onLogin(credentials);
      }
    } catch (requestError) {
      setError(requestError.message || "We couldn't sign you in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="account-card">
      <h1>{isSignup ? "Create your account." : "Welcome back."}</h1>
      <p>{isSignup ? "Sign up to keep your orders and favourites together." : "Sign in to manage your Raja Garments account."}</p>
      <form className="account-form" onSubmit={submit}>
        {isSignup && <>
          <label>Full name<input name="name" autoComplete="name" maxLength="120" required /></label>
          <label>Phone number<input name="phone" type="tel" autoComplete="tel" maxLength="40" /></label>
        </>}
        <label>Email address<input name="email" type="email" autoComplete="email" maxLength="254" required /></label>
        <label>Password<input name="password" type="password" autoComplete={isSignup ? "new-password" : "current-password"} minLength="8" maxLength="128" required />
          {isSignup && <small>Use at least 8 characters.</small>}
        </label>
        {error && <p className="account-error" role="alert">{error}</p>}
        <button className="account-submit" type="submit" disabled={loading}>{loading ? "Please wait..." : isSignup ? "Create account" : "Sign in"}</button>
      </form>
      <p className="account-switch">
        {isSignup ? "Already have an account?" : "New to Raja Garments?"}
        <button type="button" onClick={() => { setIsSignup((current) => !current); setError(""); }}>
          {isSignup ? "Sign in" : "Create account"}
        </button>
      </p>
    </section>
  );
}

export default function AccountPage({
  customer,
  onLogin,
  onSignup,
  onLogout,
  onCustomerChange,
  onWishlistChange,
  go,
}) {
  const [isSignup, setIsSignup] = useState(false);
  const [tab, setTab] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get("section");
    return sections.some((section) => section.id === requested) ? requested : "profile";
  });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(customer));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingAddress, setEditingAddress] = useState(null);
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const avatarInputRef = useRef(null);
  const profileNameRef = useRef(null);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!error) return undefined;
    const timer = window.setTimeout(() => setError(""), 5000);
    return () => window.clearTimeout(timer);
  }, [error]);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview("");
      return undefined;
    }
    const preview = URL.createObjectURL(avatarFile);
    setAvatarPreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [avatarFile]);

  const loadData = useCallback(async () => {
    if (!customer) return;
    const result = await getCustomerAccountData();
    setData(result);
    onCustomerChange?.(result.customer);
  }, [customer?.id, onCustomerChange]);

  useEffect(() => {
    if (!customer) {
      setData(null);
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    getCustomerAccountData()
      .then((result) => {
        if (!active) return;
        setData(result);
        onCustomerChange?.(result.customer);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Could not load your account.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [customer?.id, onCustomerChange]);

  useEffect(() => {
    if (!customer || !["orders", "notifications"].includes(tab)) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        loadData().catch((requestError) => setError(requestError.message || "Could not refresh orders."));
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [customer, tab, loadData]);

  const orders = data?.orders || [];
  const deliveredProducts = useMemo(() => orders
    .filter((order) => order.orderStatus === "Delivered")
    .flatMap((order) => order.items.map((item) => ({
      ...item,
      orderNumber: order.orderNumber,
      key: `${order.orderNumber}-${item.productId}`,
    }))), [orders]);

  const runAction = async (action, successMessage) => {
    setError("");
    setNotice("");
    setSaving(true);
    try {
      await action();
      await loadData();
      setNotice(successMessage);
      return true;
    } catch (requestError) {
      setError(requestError.message || "The change could not be saved.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveProfile = (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    runAction(async () => {
      const result = await updateCustomerProfile({
        name: String(form.get("name") || "").trim(),
        email: String(form.get("email") || "").trim(),
        phone: String(form.get("phone") || "").trim(),
        dateOfBirth: String(form.get("dateOfBirth") || ""),
        currentPassword: String(form.get("profileCurrentPassword") || ""),
      });
      onCustomerChange?.(result.customer);
      formElement.elements.profileCurrentPassword.value = "";
    }, "Profile changes saved.");
  };

  const saveAvatar = () => {
    if (!avatarFile) {
      setError("Choose a profile photo first.");
      return;
    }
    runAction(async () => {
      const result = await uploadCustomerAvatar(avatarFile);
      onCustomerChange?.(result.customer);
      setAvatarFile(null);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }, "Profile photo updated.");
  };

  const removeAvatar = () => runAction(async () => {
    const result = await deleteCustomerAvatar();
    onCustomerChange?.(result.customer);
    setAvatarFile(null);
    if (avatarInputRef.current) avatarInputRef.current.value = "";
  }, "Profile photo removed.");

  const changePassword = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get("newPassword") || "");
    if (newPassword !== String(form.get("confirmPassword") || "")) {
      setError("New password and confirmation do not match.");
      return;
    }
    runAction(() => changeCustomerPassword({
      currentPassword: String(form.get("currentPassword") || ""),
      newPassword,
    }), "Password changed. Other signed-in sessions have been signed out.");
    event.currentTarget.reset();
  };

  const saveAddress = (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    runAction(async () => {
      await saveCustomerAddress({
        fullName: String(form.get("fullName") || "").trim(),
        phone: String(form.get("phone") || "").trim(),
        addressLine1: String(form.get("addressLine1") || "").trim(),
        addressLine2: String(form.get("addressLine2") || "").trim(),
        city: String(form.get("city") || "").trim(),
        state: String(form.get("state") || "").trim(),
        postalCode: String(form.get("postalCode") || "").trim(),
        country: String(form.get("country") || "India").trim(),
        isDefault: form.get("isDefault") === "on",
      }, editingAddress?.id);
      setEditingAddress(null);
      formElement.reset();
    }, editingAddress ? "Address updated." : "Address added.");
  };

  const removeWishlistItem = async (productId) => {
    const next = (data?.wishlist || []).filter((product) => product.id !== productId);
    await runAction(async () => {
      await saveCustomerWishlist(next.map((product) => product.id));
      onWishlistChange?.(next.map((product) => product.id));
    }, "Wishlist updated.");
  };

  const signOut = async () => {
    setError("");
    setSaving(true);
    try {
      await onLogout();
    } catch (requestError) {
      setError(requestError.message || "Could not sign out. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!customer) return (
    <main className="account-page">
      <LoginForm isSignup={isSignup} setIsSignup={setIsSignup} onLogin={onLogin} onSignup={onSignup} />
    </main>
  );

  const profile = data?.customer || customer;
  const avatarSource = avatarPreview || profile.avatarUrl;

  return (
    <main className="account-page account-dashboard">
      {error && <p className="account-error account-feedback" role="alert">{error}</p>}
      {notice && <p className="account-notice" role="status">{notice}</p>}
      {loading && !data ? <div className="account-loading" role="status">Loading your account…</div> : (
        <div className="account-dashboard-layout">
          <nav className="account-tabs" aria-label="Account sections">
            <div className="account-sidebar-profile">
              <span className="account-sidebar-avatar">
                {avatarSource ? <img src={avatarSource} alt="" /> : <UserRound size={25} aria-hidden="true" />}
              </span>
              <span><strong>{profile.name}</strong><small>RAJA MEMBER</small></span>
            </div>
            {sections.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" className={tab === id ? "active" : ""} aria-current={tab === id ? "page" : undefined} onClick={() => { setTab(id); setError(""); setNotice(""); }}>
                <Icon size={17} aria-hidden="true" /><span>{label}</span>
                {id === "notifications" && data?.unreadNotificationCount > 0 && <b>{data.unreadNotificationCount}</b>}
                <ChevronRight className="account-tab-chevron" size={15} aria-hidden="true" />
              </button>
            ))}
            <button type="button" className="account-sidebar-logout" onClick={signOut} disabled={saving}>
              <LogOut size={17} aria-hidden="true" /><span>Logout</span>
            </button>
          </nav>
          <section className="account-panel" aria-live="polite">
            {tab === "profile" && <>
              <div className="account-panel-heading account-profile-title"><div><span className="account-panel-kicker">ACCOUNT DETAILS</span><h2>My Profile</h2><p>Keep your personal details current for a seamless experience.</p></div></div>
              <div className="account-profile-card">
                <div className="account-profile-photo">
                  {avatarSource ? <img src={avatarSource} alt={`${profile.name}'s profile`} /> : <UserRound size={42} aria-hidden="true" />}
                  <button className="account-photo-edit" type="button" aria-label="Choose a profile photo" title="Choose a profile photo" onClick={() => avatarInputRef.current?.click()}><Camera size={16} aria-hidden="true" /></button>
                  <input ref={avatarInputRef} id="account-avatar-file" className="account-file-input" type="file" accept="image/jpeg,image/png,image/webp" tabIndex={-1} onChange={(event) => setAvatarFile(event.target.files?.[0] || null)} />
                </div>
                <div className="account-profile-photo-info"><strong>{profile.name}</strong><span>Member since {formatDate(profile.createdAt)}</span><div className="account-photo-actions">
                  <button className="account-photo-button" type="button" onClick={() => profileNameRef.current?.focus()}><Pencil size={14} /> Edit Profile</button>
                  <button className="account-photo-button" type="button" onClick={() => avatarInputRef.current?.click()}><Camera size={14} /> {avatarSource ? "Change photo" : "Add a photo"}</button>
                  {avatarFile && <button className="account-photo-button account-photo-upload" type="button" onClick={saveAvatar} disabled={saving}>Upload photo</button>}
                  {profile.avatarUrl && <button className="account-photo-remove" type="button" onClick={removeAvatar} disabled={saving}>Remove</button>}
                </div><small>JPEG, PNG or WebP · up to 3 MB</small></div>
              </div>
              <div className="account-summary-grid" role="group" aria-label="Account overview">
                <button className="account-summary-card" type="button" onClick={() => { setTab("orders"); setError(""); setNotice(""); }}>
                  <span className="account-summary-icon"><Package size={20} aria-hidden="true" /></span>
                  <span className="account-summary-copy"><small>Total orders</small><strong>{orders.length}</strong></span>
                </button>
                <button className="account-summary-card" type="button" onClick={() => { setTab("wishlist"); setError(""); setNotice(""); }}>
                  <span className="account-summary-icon"><Heart size={20} aria-hidden="true" /></span>
                  <span className="account-summary-copy"><small>Wishlist items</small><strong>{data?.wishlist?.length || 0}</strong></span>
                </button>
                <button className="account-summary-card" type="button" onClick={() => { setTab("addresses"); setError(""); setNotice(""); }}>
                  <span className="account-summary-icon"><MapPin size={20} aria-hidden="true" /></span>
                  <span className="account-summary-copy"><small>Saved addresses</small><strong>{data?.addresses?.length || 0}</strong></span>
                </button>
              </div>
              <form className="account-form account-profile-form" onSubmit={saveProfile}>
                <div className="account-profile-fields">
                  <label>Full name<input ref={profileNameRef} name="name" autoComplete="name" defaultValue={profile.name} maxLength="120" required /></label>
                  <label>Email address<input name="email" type="email" autoComplete="email" defaultValue={profile.email} maxLength="254" required /></label>
                  <label>Mobile number<input name="phone" type="tel" autoComplete="tel" defaultValue={profile.phone || ""} maxLength="40" pattern="[+()0-9 -]{7,40}" title="Enter a valid phone number." /></label>
                  <label>Date of birth<input name="dateOfBirth" type="date" min="1900-01-01" max={dateInputValue()} defaultValue={profile.dateOfBirth || ""} /></label>
                </div>
                <label className="account-email-confirm">Current password <span>Only needed when changing your email address.</span><input name="profileCurrentPassword" type="password" autoComplete="current-password" maxLength="128" /></label>
                <button className="account-submit account-save-profile" type="submit" disabled={saving}>Save Changes</button>
              </form>
              <div className="account-security-card account-password-heading">
                <LockKeyhole size={20} /><div><h3>Password & security</h3><p>Choose a strong password to keep your account protected.</p></div>
              </div>
              <form className="account-form account-password-form" onSubmit={changePassword}>
                <label>Current password<input name="currentPassword" type="password" autoComplete="current-password" minLength="8" maxLength="128" required /></label>
                <label>New password<input name="newPassword" type="password" autoComplete="new-password" minLength="8" maxLength="128" required /></label>
                <label>Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" minLength="8" maxLength="128" required /></label>
                <button className="account-submit" type="submit" disabled={saving}>Save New Password</button>
              </form>
              <dl className="account-details">
                <div><dt>Account created</dt><dd>{formatDate(data?.customer.createdAt)}</dd></div>
                <div><dt>Last sign-in</dt><dd>{formatDate(data?.customer.lastLoginAt)}</dd></div>
              </dl>
            </>}

            {tab === "orders" && <>
              <div className="account-panel-heading"><div><h2>Your orders</h2><p>Order status refreshes while this section is open.</p></div><button type="button" className="account-secondary" onClick={() => loadData().catch((e) => setError(e.message))}><RefreshCw size={15} /> Refresh</button></div>
              {!orders.length && <p className="account-empty">Orders linked to your account will appear here.</p>}
              <div className="account-order-list">{orders.map((order) => (
                <article className="account-order-card" key={order.orderNumber}>
                  <header><span><strong>{order.orderNumber}</strong><small>Placed {formatDate(order.createdAt)}</small></span><Status>{order.orderStatus}</Status></header>
                  <OrderTracking order={order} />
                  <div className="account-order-lines">{order.items.map((item, index) => <p key={`${item.productId}-${index}`}>{item.quantity} × {item.productName}{item.size ? ` · ${item.size}` : ""}{item.color ? ` · ${item.color}` : ""}</p>)}</div>
                  <footer><span>{inr(order.total)} · Payment {paymentStatusLabel(order)}</span><div>
                    <a className="account-secondary" href={`/api/customer/orders/${encodeURIComponent(order.orderNumber)}/invoice`} download><Download size={15} /> Invoice</a>
                    {["New", "Processing"].includes(order.orderStatus) && <button type="button" className="account-danger" disabled={saving} onClick={() => {
                      if (window.confirm(`Cancel order ${order.orderNumber}?`)) {
                        runAction(async () => {
                          const result = await cancelCustomerOrder(order.orderNumber);
                          if (result.order.paymentStatus === "Refunded") setNotice("Order cancelled and refund processed.");
                        }, "Order cancelled.");
                      }
                    }}>Cancel order</button>}
                  </div></footer>
                </article>
              ))}</div>
            </>}

            {tab === "addresses" && <>
              <div className="account-panel-heading"><div><h2>Delivery addresses</h2><p>Save addresses for faster checkout.</p></div></div>
              <div className="account-address-list">{(data?.addresses || []).map((address) => (
                <article className="account-address-card" key={address.id}>
                  <div><strong>{address.fullName}</strong>{address.isDefault && <Status>Default</Status>}<p>{address.phone}<br />{address.addressLine1}{address.addressLine2 ? `, ${address.addressLine2}` : ""}<br />{address.city}, {address.state} {address.postalCode}<br />{address.country}</p></div>
                  <div className="account-row-actions"><button type="button" onClick={() => setEditingAddress(address)}>Edit</button><button type="button" onClick={() => {
                    if (window.confirm("Remove this delivery address?")) runAction(() => deleteCustomerAddress(address.id), "Address removed.");
                  }}><Trash2 size={15} /> Remove</button></div>
                </article>
              ))}</div>
              <h3 className="account-form-title">{editingAddress ? "Edit address" : "Add a delivery address"}</h3>
              <form className="account-form account-address-form" onSubmit={saveAddress} key={editingAddress?.id || "new-address"}>
                <label>Recipient name<input name="fullName" defaultValue={editingAddress?.fullName || customer.name} maxLength="120" required /></label>
                <label>Phone<input name="phone" type="tel" defaultValue={editingAddress?.phone || data?.customer.phone || ""} maxLength="40" required /></label>
                <label>Address line 1<input name="addressLine1" defaultValue={editingAddress?.addressLine1 || ""} maxLength="200" required /></label>
                <label>Address line 2<input name="addressLine2" defaultValue={editingAddress?.addressLine2 || ""} maxLength="200" /></label>
                <div className="account-form-grid">
                  <label>City<input name="city" defaultValue={editingAddress?.city || ""} maxLength="100" required /></label>
                  <label>State<input name="state" defaultValue={editingAddress?.state || ""} maxLength="100" required /></label>
                  <label>Postal code<input name="postalCode" defaultValue={editingAddress?.postalCode || ""} maxLength="20" required /></label>
                  <label>Country<input name="country" defaultValue={editingAddress?.country || "India"} maxLength="100" required /></label>
                </div>
                <label className="account-checkbox"><input type="checkbox" name="isDefault" defaultChecked={editingAddress?.isDefault || false} /> Set as default address</label>
                <div className="account-actions"><button className="account-submit" type="submit" disabled={saving}>{editingAddress ? "Save address" : "Add address"}</button>{editingAddress && <button type="button" className="account-secondary" onClick={() => setEditingAddress(null)}>Cancel edit</button>}</div>
              </form>
            </>}

            {tab === "wishlist" && <>
              <div className="account-panel-heading"><div><h2>Saved styles</h2><p>Your wishlist is saved to your account.</p></div></div>
              <ProductRows products={data?.wishlist} go={go} emptyLabel="Your wishlist is empty." />
              {(data?.wishlist || []).length > 0 && <div className="account-product-remove-list">{data.wishlist.map((product) => <button key={product.id} type="button" onClick={() => removeWishlistItem(product.id)} disabled={saving}><Trash2 size={15} /> Remove {product.name}</button>)}</div>}
            </>}

            {tab === "payments" && <>
              <div className="account-panel-heading"><div><h2>Payment history</h2><p>Payments reflect the current order/payment records.</p></div></div>
              <div className="account-table-wrap"><table className="account-table"><thead><tr><th>ORDER</th><th>METHOD</th><th>REFERENCE</th><th>AMOUNT</th><th>STATUS</th></tr></thead><tbody>
                {(data?.payments || []).map((payment) => <tr key={payment.orderNumber}><td>{payment.orderNumber}</td><td>{payment.provider || payment.paymentMethod}</td><td>{payment.transactionId || "—"}</td><td>{inr(payment.amount)}</td><td>{paymentStatusLabel({ paymentMethod: payment.paymentMethod, paymentStatus: payment.status })}</td></tr>)}
                {!data?.payments?.length && <tr><td colSpan="5">No payment records yet.</td></tr>}
              </tbody></table></div>
              <p className="account-muted">Refunds for Razorpay orders update after the gateway confirms processing. Manual payments must be reconciled by the store.</p>
            </>}

            {tab === "returns" && <>
              <div className="account-panel-heading"><div><h2>Returns & exchanges</h2><p>Requests are available for delivered orders. The store will update the status.</p></div></div>
              <div className="account-order-list">{(data?.requests || []).map((item) => <article className="account-request-card" key={item.id}>
                <div><strong>{item.type === "return" ? "Return" : "Exchange"} · {item.orderNumber}</strong><Status>{item.status}</Status></div>
                <p>{item.reason}</p>{item.adminNote && <small>Store update: {item.adminNote}</small>}
              </article>)}</div>
              {orders.filter((order) => order.orderStatus === "Delivered").map((order) => <form className="account-inline-form" key={order.orderNumber} onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                runAction(() => createCustomerRequest({
                  orderNumber: order.orderNumber,
                  type: String(form.get("type") || "return"),
                  reason: String(form.get("reason") || "").trim(),
                }), "Return or exchange request sent.");
                event.currentTarget.reset();
              }}>
                <strong>Request for {order.orderNumber}</strong>
                <select name="type"><option value="return">Return</option><option value="exchange">Exchange</option></select>
                <input name="reason" placeholder="Reason for your request" maxLength="1000" required />
                <button className="account-secondary" type="submit" disabled={saving}>Submit request</button>
              </form>)}
            </>}

            {tab === "coupons" && <>
              <div className="account-panel-heading"><div><h2>Coupons & offers</h2><p>Valid coupons are maintained by the store and can be applied at checkout.</p></div></div>
              {(data?.coupons || []).map((coupon) => <article className="account-coupon" key={coupon.code}>
                <Ticket size={19} /><div><strong>{coupon.code}</strong><p>{coupon.description}</p><small>{coupon.discountType === "percent" ? `${coupon.discountValue}% off` : `${inr(coupon.discountValue)} off`} · Minimum order {inr(coupon.minimumOrder)}{coupon.expiresAt ? ` · Expires ${formatDate(coupon.expiresAt)}` : ""}</small></div>
                <button type="button" onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(coupon.code);
                    setNotice("Coupon code copied.");
                  } catch (copyError) {
                    setError("Could not copy coupon code.");
                  }
                }}>Copy</button>
              </article>)}
              {!data?.coupons?.length && <p className="account-empty">No active coupons at the moment.</p>}
            </>}

            {tab === "notifications" && <>
              <div className="account-panel-heading"><div><h2>Notifications</h2><p>Order, payment, returns and support updates appear here.</p></div></div>
              {(data?.notifications || []).map((notification) => <article className={`account-notification${notification.readAt ? "" : " unread"}`} key={notification.id}>
                <div><strong>{notification.title}</strong><small>{formatDate(notification.createdAt)}</small><p>{notification.message}</p></div>
                {!notification.readAt && <button type="button" disabled={saving} onClick={() => runAction(() => markCustomerNotificationRead(notification.id), "Notification marked as read.")}>Mark read</button>}
              </article>)}
              {!data?.notifications?.length && <p className="account-empty">You have no notifications.</p>}
            </>}

            {tab === "recent" && <>
              <div className="account-panel-heading"><div><h2>Recently viewed</h2><p>Products you viewed while signed in.</p></div></div>
              <ProductRows products={data?.recentlyViewed} go={go} emptyLabel="Recently viewed products will appear here." />
            </>}

            {tab === "reviews" && <>
              <div className="account-panel-heading"><div><h2>Product reviews</h2><p>Reviews are available for products in delivered orders.</p></div></div>
              {(data?.reviews || []).map((review) => <article className="account-request-card" key={review.id}>
                <strong>{review.rating} / 5 · {review.orderNumber}</strong><p>{review.review}</p><small>{review.status}</small>
              </article>)}
              {deliveredProducts.map((item) => <form className="account-inline-form" key={item.key} onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                runAction(() => submitCustomerReview({
                  productId: item.productId,
                  orderNumber: item.orderNumber,
                  rating: Number(form.get("rating")),
                  review: String(form.get("review") || "").trim(),
                }), "Review submitted.");
                event.currentTarget.reset();
              }}>
                <strong>{item.productName} · {item.orderNumber}</strong>
                <select name="rating" aria-label="Rating"><option value="5">5 stars</option><option value="4">4 stars</option><option value="3">3 stars</option><option value="2">2 stars</option><option value="1">1 star</option></select>
                <textarea name="review" placeholder="Share your experience" maxLength="2000" required />
                <button type="submit" className="account-secondary" disabled={saving}>Submit review</button>
              </form>)}
              {!data?.reviews?.length && !deliveredProducts.length && <p className="account-empty">There are no delivered items available to review yet.</p>}
            </>}

            {tab === "feedback" && <>
              <div className="account-panel-heading">
                <div><h2>Share your feedback</h2><p>Tell us about your experience shopping with Raja Garments. Our team will review your feedback.</p></div>
                <button type="button" className="account-secondary" onClick={() => { setTab("reviews"); setError(""); setNotice(""); }}>Write a product review</button>
              </div>
              <form className="account-form account-feedback-form" onSubmit={async (event) => {
                event.preventDefault();
                const formElement = event.currentTarget;
                const form = new FormData(formElement);
                const rating = Number(form.get("rating"));
                const message = String(form.get("feedback") || "").trim();
                const submitted = await runAction(() => createCustomerTicket({
                  subject: `Store feedback — ${rating}/5 stars`,
                  message,
                }), "Thank you for sharing your feedback.");
                if (submitted) formElement.reset();
              }}>
                <label>How was your experience?
                  <select name="rating" defaultValue="5" required>
                    <option value="5">5 stars — Excellent</option>
                    <option value="4">4 stars — Good</option>
                    <option value="3">3 stars — It was okay</option>
                    <option value="2">2 stars — Could be better</option>
                    <option value="1">1 star — Poor</option>
                  </select>
                </label>
                <label>Your feedback
                  <textarea name="feedback" placeholder="Share what went well or how we can improve" maxLength="3000" required />
                </label>
                <button className="account-submit" type="submit" disabled={saving}>Send feedback</button>
              </form>
              {(data?.tickets || []).filter((ticket) => ticket.subject.startsWith("Store feedback — ")).map((ticket) => (
                <article className="account-request-card" key={ticket.id}>
                  <div><strong>{ticket.subject}</strong><Status>{ticket.status}</Status></div>
                  <p>{ticket.message}</p>
                  {ticket.adminReply && <small>Store reply: {ticket.adminReply}</small>}
                </article>
              ))}
              {!(data?.tickets || []).some((ticket) => ticket.subject.startsWith("Store feedback — ")) && (
                <p className="account-empty">Your submitted feedback will appear here.</p>
              )}
            </>}

            {tab === "support" && <>
              <div className="account-panel-heading"><div><h2>Customer support</h2><p>Send the store a support ticket; replies and status updates will show here.</p></div></div>
              <form className="account-form account-support-form" onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                runAction(() => createCustomerTicket({
                  subject: String(form.get("subject") || "").trim(),
                  message: String(form.get("message") || "").trim(),
                }), "Support ticket submitted.");
                event.currentTarget.reset();
              }}>
                <label>Subject<input name="subject" maxLength="120" required /></label>
                <label>How can we help?<textarea name="message" maxLength="3000" required /></label>
                <button className="account-submit" type="submit" disabled={saving}>Create support ticket</button>
              </form>
              {(data?.tickets || []).filter((ticket) => !ticket.subject.startsWith("Store feedback — ")).map((ticket) => <article className="account-request-card" key={ticket.id}>
                <div><strong>#{ticket.id} · {ticket.subject}</strong><Status>{ticket.status}</Status></div>
                <p>{ticket.message}</p>{ticket.adminReply && <small>Store reply: {ticket.adminReply}</small>}
              </article>)}
              {!(data?.tickets || []).some((ticket) => !ticket.subject.startsWith("Store feedback — ")) && <p className="account-empty">You have not contacted support yet.</p>}
            </>}
          </section>
        </div>
      )}
    </main>
  );
}
