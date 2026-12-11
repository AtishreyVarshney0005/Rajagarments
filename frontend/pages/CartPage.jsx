import "./CartPage.css";
import { inr, stockStatusFor } from "../data.js";
import { ProductImage } from "../components/ProductImage.jsx";

const serviceHighlights = [
  { icon: "shipping", title: "Free shipping", detail: "On every order" },
  { icon: "returns", title: "Easy returns", detail: "Shop with confidence" },
  { icon: "secure", title: "Secure payment", detail: "Protected checkout" },
  { icon: "support", title: "24/7 support", detail: "Here when you need us" },
];

function ServiceIcon({ name }) {
  const paths = {
    shipping: <><path d="M3 7h11v10H3zM14 11h4l3 3v3h-7z" /><circle cx="7.5" cy="18" r="1.8" /><circle cx="17.5" cy="18" r="1.8" /></>,
    returns: <><path d="M4 10V5m0 0h5M4 5l4 4a8 8 0 1 1-1 9" /><path d="M12 9v4l3 2" /></>,
    secure: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" /></>,
    support: <><path d="M4 13v-2a8 8 0 0 1 16 0v2" /><path d="M4 13h3v6H6a2 2 0 0 1-2-2zm16 0h-3v6h1a2 2 0 0 0 2-2zm-9 7h3" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export default function CartPage({ items, go, removeItem, updateQuantity, onCheckout }) {
  const itemCount = items.reduce((count, item) => count + (item.quantity || 1), 0);
  const subtotal = items.reduce(
    (sum, item) => sum + (item.mrp || item.price) * (item.quantity || 1),
    0,
  );
  const savings = items.reduce(
    (sum, item) => sum + Math.max(0, (item.mrp || item.price) - item.price) * (item.quantity || 1),
    0,
  );
  const total = subtotal - savings;

  return (
    <main className="cart-page">
      <nav className="cart-breadcrumb" aria-label="Breadcrumb">
        <button type="button" onClick={() => go("/")}>Home</button>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Shopping bag</span>
      </nav>

      <header className="cart-heading">
        <div>
          <p>YOUR RAJA EDIT</p>
          <h1>Your shopping bag <span>{itemCount} {itemCount === 1 ? "item" : "items"}</span></h1>
        </div>
        <button type="button" onClick={() => go("/products?all=1")}>
          Continue shopping <span aria-hidden="true">→</span>
        </button>
      </header>

      <section className="cart-service-highlights" aria-label="Shopping benefits">
        {serviceHighlights.map((service) => (
          <div className="cart-service-item" key={service.icon}>
            <span className="cart-service-icon"><ServiceIcon name={service.icon} /></span>
            <span>
              <strong>{service.title}</strong>
              <small>{service.detail}</small>
            </span>
          </div>
        ))}
      </section>

      <div className="cart-content-grid">
        <section className="cart-items-section" aria-label="Items in your shopping bag">
          {items.length > 0 ? (
            <div className="cart-items-list">
              {items.map((item) => {
                const quantity = item.quantity || 1;
                const originalPrice = item.mrp || item.price;
                const stockStatus = stockStatusFor(item);
                return (
                  <article className="cart-item-card" key={item.lineId}>
                    <ProductImage
                      className="cart-item-image"
                      src={item.image}
                      alt={item.name}
                    />
                    <div className="cart-item-information">
                      <div className="cart-item-topline">
                        <div>
                          <span className="cart-item-category">{item.category || "RAJA GARMENTS"}</span>
                          <h2>{item.name}</h2>
                        </div>
                        <button
                          type="button"
                          className="cart-remove-button"
                          aria-label={`Remove ${item.name} from cart`}
                          onClick={() => removeItem(item.lineId)}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M4 7h16M10 11v6m4-6v6M5 7l1 13h12l1-13M9 7V4h6v3" />
                          </svg>
                          <span>Remove</span>
                        </button>
                      </div>
                      <div className="cart-item-attributes">
                        <span>Size <strong>{item.size}</strong></span>
                        <span className="cart-attribute-divider" aria-hidden="true" />
                        <span>Colour <strong>{item.color?.name || "Selected colour"}</strong></span>
                      </div>
                      <div className="cart-stock-status">
                        <span className={stockStatus.isOutOfStock ? "is-out-of-stock" : ""} aria-hidden="true" />
                        <strong className={stockStatus.isOutOfStock ? "is-out-of-stock" : ""}>{stockStatus.label}</strong>
                      </div>
                      <div className="cart-item-bottom">
                        <div className="cart-quantity-control" role="group" aria-label={`Quantity for ${item.name}`}>
                          <button
                            type="button"
                            aria-label={`Decrease quantity of ${item.name}`}
                            disabled={quantity <= 1}
                            onClick={() => updateQuantity(item.lineId, quantity - 1)}
                          >
                            −
                          </button>
                          <output aria-live="polite" aria-label={`Quantity: ${quantity}`}>{quantity}</output>
                          <button
                            type="button"
                            aria-label={`Increase quantity of ${item.name}`}
                            disabled={quantity >= 10 || (stockStatus.isTracked && quantity >= item.stock)}
                            onClick={() => updateQuantity(item.lineId, quantity + 1)}
                          >
                            +
                          </button>
                        </div>
                        <div className="cart-item-pricing">
                          <span>Item total</span>
                          <strong>{inr(item.price * quantity)}</strong>
                          {originalPrice > item.price && (
                            <s>{inr(originalPrice * quantity)}</s>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="cart-empty-state">
              <span aria-hidden="true">✳</span>
              <p className="cart-empty-eyebrow">A LITTLE ROOM FOR SOMETHING LOVELY</p>
              <h2>Your bag is taking a breather.</h2>
              <p>Explore thoughtful styles for every generation and find a new favourite.</p>
              <button type="button" onClick={() => go("/products?all=1")}>
                Explore the collection <span aria-hidden="true">→</span>
              </button>
            </div>
          )}
        </section>

        <aside className="cart-summary-card" aria-labelledby="cart-summary-title">
          <div className="cart-summary-heading">
            <h2 id="cart-summary-title">Order summary</h2>
            <span>{itemCount} {itemCount === 1 ? "item" : "items"}</span>
          </div>
          <div className="cart-summary-lines">
            <div><span>Subtotal</span><strong>{inr(subtotal)}</strong></div>
            <div className="cart-summary-discount"><span>Style savings</span><strong>− {inr(savings)}</strong></div>
            <div><span>Shipping</span><strong className="cart-free-shipping">FREE</strong></div>
          </div>
          <div className="cart-summary-total">
            <span>Total payable <small>Inclusive of taxes</small></span>
            <strong>{inr(total)}</strong>
          </div>
          <button
            type="button"
            className="cart-checkout-button"
            disabled={items.length === 0}
            onClick={onCheckout}
          >
            Proceed to Checkout <span aria-hidden="true">→</span>
          </button>
          <div className="cart-summary-security">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="4" y="10" width="16" height="11" rx="2" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
            </svg>
            <span>Safe, secure checkout</span>
          </div>
          <p className="cart-summary-note">You save <strong>{inr(savings)}</strong> on this bag.</p>
        </aside>
      </div>
    </main>
  );
}
