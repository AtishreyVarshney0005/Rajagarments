import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Heart, ShoppingBag, Star } from "lucide-react";
import { discount, fabricOf, inr, stockStatusFor } from "../data.js";
import { ProductImage } from "./ProductImage.jsx";
import "./ProductCard.css";

export default function ProductCard({
  product,
  go,
  addToCart,
  toggleWishlist,
  isWishlisted,
  imageLoading = "lazy",
  imagePriority = false,
}) {
  const [added, setAdded] = useState(false);
  const [isImageHovered, setIsImageHovered] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const feedbackTimer = useRef(null);
  const quickAddSize = product.sizes?.[0] || "One size";
  const fabric = fabricOf(product);
  const stockStatus = stockStatusFor(product);
  const productImageOrder = ["front", "right", "back", "left", "detail1", "detail2", "detail3"];
  const productImageKeys = new Set(productImageOrder);
  const productImages = [
    product.images?.front || product.image,
    ...productImageOrder.slice(1).map((view) => product.images?.[view]),
    ...Object.entries(product.images || {})
      .filter(([view]) => !productImageKeys.has(view))
      .map(([, image]) => image),
  ].filter((image, index, images) => typeof image === "string" && image && images.indexOf(image) === index);
  const displayedImage = productImages[activeImageIndex] || product.image;

  useEffect(() => () => window.clearTimeout(feedbackTimer.current), []);

  useEffect(() => {
    if (!isImageHovered || productImages.length < 2) return undefined;
    const imageTimer = window.setInterval(() => {
      setActiveImageIndex((index) => (index + 1) % productImages.length);
    }, 1000);
    return () => window.clearInterval(imageTimer);
  }, [isImageHovered, productImages.length]);

  const stopImagePreview = () => {
    setIsImageHovered(false);
    setActiveImageIndex(0);
  };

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
          onMouseEnter={() => {
            if (productImages.length > 1) setIsImageHovered(true);
          }}
          onMouseLeave={stopImagePreview}
          aria-label={`View ${product.name}`}
        >
          <ProductImage
            src={displayedImage}
            srcSet={displayedImage === product.image ? product.imageSrcSet : undefined}
            sizes="(max-width: 720px) 50vw, 25vw"
            alt={product.name}
            loading={imageLoading}
            fetchpriority={imagePriority ? "high" : undefined}
          />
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
        <div className={`store-product-stock${stockStatus.isOutOfStock ? " is-out-of-stock" : ""}`}>
          <span aria-hidden="true" />
          <strong>{stockStatus.label}</strong>
        </div>
        <div className="store-product-price">
          <strong>{inr(product.price)}</strong>
          <s>{inr(product.mrp)}</s>
          <span>Save {inr(product.mrp - product.price)}</span>
        </div>
        <button
          className={`store-product-add${added ? " is-added" : ""}`}
          type="button"
          onClick={handleAddToCart}
          disabled={stockStatus.isOutOfStock}
          aria-label={
            stockStatus.isOutOfStock
              ? `${product.name} is out of stock`
              : added
              ? `${product.name} added to cart`
              : `Add ${product.name} to cart, size ${quickAddSize}`
          }
        >
          <ShoppingBag aria-hidden="true" />
          {stockStatus.isOutOfStock ? "Out of stock" : added ? "Added to bag" : `Add to bag · ${quickAddSize}`}
        </button>
      </div>
    </article>
  );
}
