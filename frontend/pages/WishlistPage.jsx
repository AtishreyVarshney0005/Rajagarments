import { discount, inr } from "../data.js";
import { ProductImage } from "../components/ProductImage.jsx";
import { RemoveButton } from "../components/RemoveButton.jsx";

export default function WishlistPage({ items, go, removeItem }) {
  return (
    <main className="wishlist-page">
      <h1 className="page-title">Your wishlist <small>({items.length} items)</small></h1>
      {items.length === 0 ? (
        <div className="empty-state">
          <p>Save your favourite styles here.</p>
          <button className="primary" onClick={() => go("/products")}>Explore collection</button>
        </div>
      ) : (
        <div className="grid">
          {items.map((item) => (
            <article className="card wishlist-card" key={item.id}>
              <button className="wishlist-product" onClick={() => go(`/products/${item.id}`)}>
                <ProductImage src={item.image} alt={item.name} />
                <b>{item.name}</b>
                <span>{inr(item.price)} <s>{inr(item.mrp)}</s> <em>{discount(item)}% off</em></span>
              </button>
              <RemoveButton
                label={`Remove ${item.name} from wishlist`}
                onClick={() => removeItem(item.id)}
              />
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
