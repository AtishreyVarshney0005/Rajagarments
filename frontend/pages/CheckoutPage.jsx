import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { inr } from "../data.js";
import { createCustomerCheckoutOrder, getCustomerAccountData, verifyCustomerCheckout } from "../adminApi.js";
import "./AccountPage.css";
import "./CartPage.css";

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-razorpay-checkout="true"]');
    if (existing) {
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", () => reject(new Error("Razorpay checkout could not be loaded.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.dataset.razorpayCheckout = "true";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Razorpay checkout could not be loaded."));
    document.body.appendChild(script);
  });
}

export default function CheckoutPage({ items, customer, onComplete, go }) {
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(Boolean(customer));
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  const subtotal = useMemo(() => items.reduce((sum, item) => sum + item.price * (item.quantity || 1), 0), [items]);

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

  const startPayment = async (event) => {
    event.preventDefault();
    setError("");
    if (!items.length) {
      setError("Your shopping bag is empty.");
      return;
    }
    if (!addressId) {
      setError("Add a delivery address in My Account before checkout.");
      return;
    }
    setPaying(true);
    try {
      const order = await createCustomerCheckoutOrder({
        addressId: Number(addressId),
        couponCode: couponCode.trim(),
        items: items.map((item) => ({
          productId: item.id,
          quantity: item.quantity || 1,
          size: item.size || "",
          color: item.color?.name || "",
        })),
      });
      await loadRazorpay();
      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: "Raja Garments",
        description: `Order ${order.orderNumber}`,
        order_id: order.razorpayOrderId,
        prefill: {
          name: order.customer.name,
          email: order.customer.email,
          contact: order.customer.phone,
        },
        notes: { order_number: order.orderNumber },
        theme: { color: "#806344" },
        handler: async (paymentResponse) => {
          try {
            await verifyCustomerCheckout(paymentResponse);
            onComplete(order.orderNumber);
          } catch (verificationError) {
            setError(verificationError.message || "Payment confirmation could not be completed. Refresh your orders before trying again.");
            setPaying(false);
          }
        },
        modal: { ondismiss: () => setPaying(false) },
      });
      checkout.on("payment.failed", (paymentResponse) => {
        setError(paymentResponse.error?.description || "Payment was not completed. You can try again.");
        setPaying(false);
      });
      checkout.open();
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
      <header className="checkout-heading"><div><p>RAJA GARMENTS</p><h1>Secure checkout</h1><span>Pay securely with Razorpay.</span></div><LockKeyhole size={24} /></header>
      {error && <p className="account-error checkout-error" role="alert">{error}</p>}
      {loading ? <p>Loading saved delivery addresses…</p> : (
        <div className="checkout-layout">
          <form className="checkout-card" onSubmit={startPayment}>
            <h2>Delivery address</h2>
            {addresses.length ? <div className="checkout-addresses">
              {addresses.map((address) => <label className="checkout-address" key={address.id}>
                <input type="radio" name="address" checked={addressId === String(address.id)} onChange={() => setAddressId(String(address.id))} />
                <span><strong>{address.fullName}{address.isDefault ? " · Default" : ""}</strong><small>{address.phone} · {address.addressLine1}{address.addressLine2 ? `, ${address.addressLine2}` : ""}, {address.city}, {address.state} {address.postalCode}</small></span>
              </label>)}
            </div> : <div className="checkout-no-address"><p>No delivery address saved yet.</p><button type="button" className="account-secondary" onClick={() => go("/account")}>Add address in My Account</button></div>}
            <h2>Coupon code</h2>
            <label className="checkout-coupon">Enter coupon<input value={couponCode} onChange={(event) => setCouponCode(event.target.value)} maxLength="32" placeholder="Optional" /></label>
            {coupons.length > 0 && <p className="checkout-coupon-note">Available: {coupons.map((coupon) => coupon.code).join(", ")}</p>}
            <button type="submit" className="cart-checkout-button" disabled={paying || loading || !addresses.length || !items.length}>
              {paying ? "Waiting for payment…" : "Pay securely"} <span aria-hidden="true">→</span>
            </button>
            <p className="checkout-small">Your payment is confirmed by the Raja Garments backend before an order is marked paid.</p>
          </form>
          <aside className="checkout-card checkout-summary"><h2>Order summary</h2>
            {items.map((item) => <div className="checkout-summary-item" key={item.lineId}><span>{item.name} × {item.quantity || 1}</span><strong>{inr(item.price * (item.quantity || 1))}</strong></div>)}
            <div className="checkout-summary-total"><span>Subtotal (final coupon checked at payment)</span><strong>{inr(subtotal)}</strong></div>
            <p className="checkout-small">Delivery and taxes are included in displayed product pricing.</p>
          </aside>
        </div>
      )}
      <button className="account-back" type="button" onClick={() => go("/cart")}><ArrowLeft size={16} /> Back to bag</button>
    </main>
  );
}
