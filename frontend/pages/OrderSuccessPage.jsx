import { ArrowRight, Banknote, Check, Package, ShoppingBag } from "lucide-react";
import "./OrderSuccessPage.css";

export default function OrderSuccessPage({ orderNumber, go }) {
  const isConfirmed = Boolean(orderNumber);

  return (
    <main className="order-success-page">
      <section className="order-success-card" aria-labelledby="order-success-heading">
        <span className={`order-success-icon${isConfirmed ? "" : " is-unconfirmed"}`}>
          {isConfirmed ? <Check size={30} aria-hidden="true" /> : <Package size={28} aria-hidden="true" />}
        </span>
        <p className="order-success-eyebrow">RAJA GARMENTS</p>
        <h1 id="order-success-heading">
          {isConfirmed ? "Order successfully booked!" : "Order confirmation unavailable"}
        </h1>
        <p className="order-success-message">
          {isConfirmed
            ? "Thank you for your order. We’ll prepare it for delivery and keep you updated."
            : "We couldn’t find an order reference for this page. Check My Orders for your latest order."}
        </p>
        {isConfirmed && (
          <>
            <div className="order-success-reference">
              <span>ORDER NUMBER</span>
              <strong>{orderNumber}</strong>
            </div>
            <div className="order-success-payment">
              <Banknote size={18} aria-hidden="true" />
              <span>Payment method<strong>Cash on Delivery</strong></span>
            </div>
          </>
        )}
        <div className="order-success-actions">
          <button type="button" className="order-success-primary" onClick={() => go("/account?section=orders")}>
            View my orders <ArrowRight size={16} aria-hidden="true" />
          </button>
          <button type="button" className="order-success-secondary" onClick={() => go("/products?all=1")}>
            <ShoppingBag size={16} aria-hidden="true" /> Continue shopping
          </button>
        </div>
      </section>
    </main>
  );
}
