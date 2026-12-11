import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Banknote,
  Check,
  LockKeyhole,
  MessageCircle,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { inr } from "../data.js";
import {
  createCustomerCheckoutOrder,
  getCustomerAccountData,
  saveCustomerAddress,
} from "../adminApi.js";
import "./AccountPage.css";
import "./CartPage.css";

export default function CheckoutPage({ items, customer, onComplete, go }) {
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [coupons, setCoupons] = useState([]);
  const [appliedCouponCode, setAppliedCouponCode] = useState("");
  const [couponFeedback, setCouponFeedback] = useState(null);
  const [loading, setLoading] = useState(Boolean(customer));
  const [paying, setPaying] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [error, setError] = useState("");
  const subtotal = useMemo(() => items.reduce((sum, item) => sum + item.price * (item.quantity || 1), 0), [items]);
  const appliedCoupon = coupons.find((coupon) => coupon.code.toUpperCase() === appliedCouponCode);
  const couponDiscount = appliedCoupon
    ? Math.min(subtotal, appliedCoupon.discountType === "percent"
      ? Math.floor(subtotal * appliedCoupon.discountValue / 100)
      : appliedCoupon.discountValue)
    : 0;
  const whatsappItems = items
    .map((item) => `${item.name} x${item.quantity || 1}`)
    .join(", ");
  const whatsappMessage = `Hello Raja Garments, I would like to arrange payment for these items via WhatsApp: ${whatsappItems}. Total: ${inr(subtotal - couponDiscount)}.`;
  const whatsappUrl = `https://wa.me/917022007372?text=${encodeURIComponent(whatsappMessage)}`;

  const applyCoupon = () => {
    const normalizedCode = couponCode.trim().toUpperCase();
    if (!normalizedCode) {
      setCouponFeedback({ error: true, message: "Enter a coupon code first." });
      setAppliedCouponCode("");
      return;
    }
    const coupon = coupons.find((availableCoupon) => availableCoupon.code.toUpperCase() === normalizedCode);
    if (!coupon) {
      setCouponFeedback({ error: true, message: "This coupon is invalid or no longer available." });
      setAppliedCouponCode("");
      return;
    }
    if (subtotal < coupon.minimumOrder) {
      setCouponFeedback({ error: true, message: `This coupon requires a minimum order of ${inr(coupon.minimumOrder)}.` });
      setAppliedCouponCode("");
      return;
    }
    setCouponCode(normalizedCode);
    setAppliedCouponCode(normalizedCode);
    setCouponFeedback({ error: false, message: `${normalizedCode} applied successfully.` });
  };

  useEffect(() => {
    if (!customer) return undefined;
    let active = true;
    getCustomerAccountData()
      .then((result) => {
        if (!active) return;
        setAddresses(result.addresses);
        setCoupons(result.coupons);
        setAddressId(String(result.addresses.find((address) => address.isDefault)?.id || result.addresses[0]?.id || ""));
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [customer?.id]);

  const saveAddress = async (event) => {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    setSavingAddress(true);
    try {
      const address = await saveCustomerAddress({
        fullName: String(form.get("fullName") || "").trim(),
        phone: String(form.get("phone") || "").trim(),
        addressLine1: String(form.get("addressLine1") || "").trim(),
        addressLine2: String(form.get("addressLine2") || "").trim(),
        city: String(form.get("city") || "").trim(),
        state: String(form.get("state") || "").trim(),
        postalCode: String(form.get("postalCode") || "").trim(),
        country: String(form.get("country") || "India").trim(),
        isDefault: true,
      });
      setAddresses((current) => [address, ...current.filter((saved) => saved.id !== address.id)]);
      setAddressId(String(address.id));
    } catch (requestError) {
      setError(requestError.message || "Could not save your delivery address.");
    } finally {
      setSavingAddress(false);
    }
  };

  const startCheckout = async (event) => {
    event.preventDefault();
    setError("");
    if (!items.length) {
      setError("Your shopping bag is empty.");
      return;
    }
    if (!addressId) {
      setError("Add and save a delivery address before placing your order.");
      return;
    }
    setPaying(true);
    try {
      const order = await createCustomerCheckoutOrder({
        addressId: Number(addressId),
        couponCode: couponCode.trim(),
        paymentMethod: "COD",
        items: items.map((item) => ({
          productId: item.id,
          quantity: item.quantity || 1,
          size: item.size || "",
          color: item.color?.name || "",
        })),
      });

      if (!order.orderNumber || order.paymentMethod !== "COD") {
        throw new Error("Cash on Delivery could not be confirmed. Please try again.");
      }
      onComplete(order.orderNumber);
    } catch (requestError) {
      setError(requestError.message || "Checkout could not be started.");
      setPaying(false);
    }
  };

  if (!customer) return (
    <main className="checkout-page">
      <section className="checkout-card"><h1>Sign in to checkout</h1><p>Your orders and delivery details are saved to your Raja account.</p><button className="account-submit" type="button" onClick={() => go("/account?next=/checkout")}>Sign in / create account</button></section>
    </main>
  );

  return (
    <main className="checkout-page">
      <nav className="cart-breadcrumb" aria-label="Breadcrumb"><button type="button" onClick={() => go("/cart")}>Shopping bag</button><span>/</span><span aria-current="page">Checkout</span></nav>
      <header className="checkout-heading"><div><p>RAJA GARMENTS</p><h1>Secure checkout</h1><span>Thoughtful details. A seamless, secure purchase.</span></div><div className="checkout-lock"><LockKeyhole size={20} /><span>SECURE CHECKOUT</span></div></header>
      {error && <p className="account-error checkout-error" role="alert">{error}</p>}
      {loading ? <p>Loading saved delivery addresses…</p> : (
        <div className="checkout-layout">
          <section className="checkout-card checkout-details">
            <div className="checkout-section-heading"><span className="checkout-step">01</span><div><h2>Delivery address</h2><p>Where should we send your order?</p></div></div>
            {addresses.length ? <div className="checkout-addresses">
              {addresses.map((address) => <label className={`checkout-address${addressId === String(address.id) ? " is-selected" : ""}`} key={address.id}>
                <input type="radio" name="address" checked={addressId === String(address.id)} onChange={() => setAddressId(String(address.id))} />
                <span><strong>{address.fullName}{address.isDefault ? " · Default" : ""}</strong><small>{address.phone} · {address.addressLine1}{address.addressLine2 ? `, ${address.addressLine2}` : ""}, {address.city}, {address.state} {address.postalCode}</small></span>
                {addressId === String(address.id) && <Check className="checkout-address-check" size={18} aria-hidden="true" />}
              </label>)}
            </div> : <form className="account-form account-address-form checkout-inline-address" onSubmit={saveAddress}>
              <p>No saved address yet. Add your delivery details here to continue.</p>
              <label>Recipient name<input name="fullName" autoComplete="name" defaultValue={customer.name || ""} maxLength="120" required /></label>
              <label>Phone<input name="phone" type="tel" autoComplete="tel" defaultValue={customer.phone || ""} maxLength="40" required /></label>
              <label>Address line 1<input name="addressLine1" autoComplete="address-line1" maxLength="200" required /></label>
              <label>Address line 2<input name="addressLine2" autoComplete="address-line2" maxLength="200" /></label>
              <div className="account-form-grid">
                <label>City<input name="city" autoComplete="address-level2" maxLength="100" required /></label>
                <label>State<input name="state" autoComplete="address-level1" maxLength="100" required /></label>
                <label>Postal code<input name="postalCode" autoComplete="postal-code" maxLength="20" required /></label>
                <label>Country<input name="country" autoComplete="country-name" defaultValue="India" maxLength="100" required /></label>
              </div>
              <button className="account-submit" type="submit" disabled={savingAddress || paying}>
                {savingAddress ? "Saving address…" : "Save delivery address"}
              </button>
            </form>}

            <div className="checkout-section-heading checkout-payment-heading"><span className="checkout-step">02</span><div><h2>Payment method</h2><p>Pay on delivery or contact us on WhatsApp.</p></div></div>
            <div className="checkout-payment-options">
              <div className="checkout-payment-option is-selected checkout-payment-static">
                <span className="checkout-payment-icon"><Banknote size={21} /></span>
                <span className="checkout-payment-copy"><strong>Cash on Delivery</strong><small>Pay when your order arrives</small></span>
                <span className="checkout-radio-indicator" aria-hidden="true"><Check size={13} /></span>
              </div>
              <a className="checkout-whatsapp-button" href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                <MessageCircle size={20} aria-hidden="true" />
                <span><strong>Pay via WhatsApp</strong><small>Message us at +91 70220 07372 to arrange payment</small></span>
              </a>
            </div>
            <div className="checkout-trust-note"><ShieldCheck size={17} /><span>Your order is confirmed when you place it. Pay cash at delivery.</span></div>
          </section>

          <aside className="checkout-card checkout-summary">
            <div className="checkout-section-heading checkout-summary-heading"><span className="checkout-step">03</span><div><h2>Order summary</h2><p>{items.length} {items.length === 1 ? "item" : "items"} in your bag</p></div></div>
            <div className="checkout-summary-items">
              {items.map((item) => <div className="checkout-summary-item" key={item.lineId}><span>{item.name} <small>× {item.quantity || 1}</small></span><strong>{inr(item.price * (item.quantity || 1))}</strong></div>)}
            </div>
            <div className="checkout-coupon-entry">
              <label className="checkout-coupon">Coupon code<input value={couponCode} onChange={(event) => {
                setCouponCode(event.target.value);
                setAppliedCouponCode("");
                setCouponFeedback(null);
              }} maxLength="32" placeholder="Enter code (optional)" /></label>
              <button type="button" className="checkout-coupon-apply" onClick={applyCoupon} disabled={paying || !couponCode.trim()}>Apply</button>
            </div>
            {couponFeedback && <p className={`checkout-coupon-feedback${couponFeedback.error ? " is-error" : ""}`} role="status">{couponFeedback.message}</p>}
            <div className="checkout-summary-total"><span>Subtotal</span><strong>{inr(subtotal)}</strong></div>
            <div className="checkout-summary-grand-total"><span>Total</span><strong>{inr(subtotal - couponDiscount)}</strong></div>
            <p className="checkout-small">Coupon eligibility and final prices are verified by the store before your order is placed.</p>
            <button type="button" className="checkout-place-order" onClick={startCheckout} disabled={paying || loading || savingAddress}>
              {loading ? "Loading checkout…" : paying ? "Placing order…" : "Place Order"} <span aria-hidden="true">→</span>
            </button>
            <div className="checkout-secure-badge"><Truck size={15} /><span>Cash on delivery</span><span className="checkout-badge-divider" /><ShieldCheck size={14} /><span>Reliable delivery</span></div>
          </aside>
        </div>
      )}
      <button className="checkout-back-button" type="button" onClick={() => go("/cart")}><ArrowLeft size={17} /><span>Back to bag</span></button>
    </main>
  );
}
