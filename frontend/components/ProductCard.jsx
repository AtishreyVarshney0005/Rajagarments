import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Heart, ShoppingBag, Star } from "lucide-react";
import { discount, fabricOf, inr } from "../data.js";
import { ProductImage } from "./ProductImage.jsx";
import "./ProductCard.css";

export default function ProductCard({
  product,
  go,
  addToCart,
  toggleWishlist,
  isWishlisted,
}) {
  const [added, setAdded] = useState(false);
  const feedbackTimer = useRef(null);
  const quickAddSize = product.sizes?.[0] || "One size";
  const fabric = fabricOf(product);

  useEffect(() => () => window.clearTimeout(feedbackTimer.current), []);

  const handleAddToCart = () => {
    addToCart({
      ...product,
      size: quickAddSize,
      color: product.color,
      quantity: 1,
    });
    setAdded(true);
    window.clearTimeout(feedbackTimer.current);
    feedbackTimer.current = window.setTimeout(() => setAdded(false), 1800);
  };

  return (
    <article className="store-product-card">
      <div className="store-product-art">
        <button
          className="store-product-open"
          type="button"
          onClick={() => go(`/products/${product.id}`)}
          aria-label={`View ${product.name}`}
        >
          <ProductImage src={product.image} alt={product.name} />
        </button>
        <span className="store-product-discount">{discount(product)}% OFF</span>
        <button
          className={`store-product-wishlist${isWishlisted ? " is-saved" : ""}`}
          type="button"
          aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          aria-pressed={isWishlisted}
          onClick={toggleWishlist}
        >
          <Heart aria-hidden="true" />
        </button>
        {product.popularity >= 90 && (
          <span className="store-product-bestseller">BESTSELLER</span>
        )}
      </div>
      <div className="store-product-copy">
        <div className="store-product-meta">
          <span>{product.category}</span>
          <span className="store-product-rating">
            <Star aria-hidden="true" />
            {product.rating ? product.rating.toFixed(1) : "New"}
          </span>
        </div>
        <button
          className="store-product-name"
          type="button"
          onClick={() => go(`/products/${product.id}`)}
        >
          {product.name}
          <ArrowUpRight aria-hidden="true" />
        </button>
        {fabric && <p className="store-product-fabric">{fabric}</p>}
        <div className="store-product-price">
          <strong>{inr(product.price)}</strong>
          <s>{inr(product.mrp)}</s>
          <span>Save {inr(product.mrp - product.price)}</span>
        </div>
        <button
          className={`store-product-add${added ? " is-added" : ""}`}
          type="button"
          onClick={handleAddToCart}
          aria-label={
            added
              ? `${product.name} added to cart`
              : `Add ${product.name} to cart, size ${quickAddSize}`
          }
        >
          <ShoppingBag aria-hidden="true" />
          {added ? "Added to bag" : `Add to bag · ${quickAddSize}`}
        </button>
      </div>
    </article>
  );
}
