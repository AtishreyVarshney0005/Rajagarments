import { useEffect, useState } from "react";
import "./ProductPage.css";
import { COLORS, REVIEWS, discount, inr, stockStatusFor } from "../data.js";
import { ProductImage } from "../components/ProductImage.jsx";
import { Stars } from "../components/Reviews.jsx";
import { getProductReviews } from "../adminApi.js";

export default function ProductPage({
  item,
  products,
  addToCart,
  buyNow,
  isWishlisted,
  toggleWishlist,
  customer,
  go,
}) {
  const sizes = Array.isArray(item.sizes) && item.sizes.length ? item.sizes : ["One size"];
  const [size, setSize] = useState(sizes.includes("M") ? "M" : sizes[0]);
  const productColors = Array.isArray(item.availableColors) && item.availableColors.length
    ? item.availableColors
    : COLORS;
  const [selectedColor, setSelectedColor] = useState(
    productColors.find((color) => color.name === item.color?.name) || productColors[0],
  );
  const [quantity, setQuantity] = useState(1);
  const [activeView, setActiveView] = useState("front-0");
  const [zoomOpen, setZoomOpen] = useState(false);
  const [customerReviews, setCustomerReviews] = useState([]);
  const viewLabels = { front: "Front", left: "Left", right: "Right", back: "Back" };
  const imageEntries = Object.entries(item.images || {})
    .filter(([, src]) => typeof src === "string" && src)
    .slice(0, 7);
  if (!imageEntries.some(([, src]) => src === item.image) && item.image) {
    imageEntries.unshift(["front", item.image]);
  }
  const productViews = imageEntries.slice(0, 7).map(([view, src], index) => ({
    id: `${view}-${index}`,
    src,
    srcSet: item.imageSrcSets?.[view] || (src === item.image ? item.imageSrcSet : undefined),
    type: "image",
    label: viewLabels[view] || (view.startsWith("detail") ? `Detail ${view.slice(6)}` : `View ${index + 1}`),
  }));
  if (item.video) {
    const isAnimation = /\.(gif|webp)(?:[?#]|$)/i.test(item.video);
    productViews.push({
      id: "video",
      src: item.video,
      type: isAnimation ? "image" : "video",
      label: isAnimation ? "Animation" : "Video",
    });
  }
  if (!productViews.length && item.image) {
    productViews.push({ id: "front-0", label: "Front", src: item.image, type: "image" });
  }
  const selectedView =
    productViews.find((view) => view.id === activeView) || productViews[0];
  const relatedProducts = products
    .filter((product) => product.category === item.category && product.id !== item.id)
    .slice(0, 4);
  const ratingReviews = item.reviews > 0 ? REVIEWS.slice(0, 3) : [];
  const visibleReviews = customerReviews.length
    ? customerReviews.map((review) => ({
      name: review.customerName,
      text: review.review,
      stars: review.rating,
    }))
    : ratingReviews;
  const reviewCount = customerReviews.length || item.reviews;
  const averageRating = customerReviews.length
    ? customerReviews.reduce((sum, review) => sum + review.rating, 0) / customerReviews.length
    : item.rating;
  const fabric = item.productDetails?.find(([label]) => label === "Fabric")?.[1];
  const material = item.productDetails?.find(([label]) => label === "Material")?.[1];
  const fit = item.productDetails?.find(([label]) => label === "Fit")?.[1];
  const stockStatus = stockStatusFor(item);
  const maxQuantity = stockStatus.isTracked ? Math.min(10, item.stock) : 10;

  useEffect(() => {
    let active = true;
    getProductReviews(item.id)
      .then((reviews) => { if (active) setCustomerReviews(reviews); })
      .catch((error) => console.error("Could not load product reviews.", error));
    return () => { active = false; };
  }, [item.id]);

  useEffect(() => {
    if (!zoomOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setZoomOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [zoomOpen]);

  const selectedItem = { ...item, size, color: selectedColor, quantity };
  const reviewsLink = () => document.getElementById("customer-reviews")?.scrollIntoView({
    behavior: "smooth",
    block: "start",
  });

  return (
    <main className="product-page">
      <nav className="product-breadcrumb" aria-label="Breadcrumb">
        <button type="button" onClick={() => go("/")}>Home</button>
        <span aria-hidden="true">/</span>
        <button
          type="button"
          onClick={() => go(`/products?category=${encodeURIComponent(item.category)}`)}
        >
          {item.category}
        </button>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{item.name}</span>
      </nav>

      <div className="product-layout">
        <section
          className={`gallery${productViews.length > 1 ? " has-product-views" : ""}`}
          aria-label="Product images"
        >
          <div className="product-image-stage">
            {selectedView?.type === "video" ? (
              <video
                className="product-media-main"
                src={selectedView.src}
                muted
                loop
                playsInline
                preload="metadata"
                aria-label={`${item.name} product video`}
                onMouseEnter={(event) => event.currentTarget.play().catch(() => {})}
                onMouseLeave={(event) => {
                  event.currentTarget.pause();
                  event.currentTarget.currentTime = 0;
                }}
              />
            ) : (
              <ProductImage
                className="product-image-main"
                src={selectedView?.src}
                srcSet={selectedView?.srcSet}
                sizes="(max-width: 760px) 100vw, 52vw"
                alt={`${item.name}${selectedView ? ` — ${selectedView.label} view` : ""}`}
                loading="eager"
                fetchpriority="high"
              />
            )}
            {selectedView?.src && selectedView.type !== "video" && (
              <button
                type="button"
                className="product-zoom-trigger"
                onClick={() => setZoomOpen(true)}
                aria-label="Open a larger product image"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="10.8" cy="10.8" r="6.4" />
                  <path d="m15.5 15.5 5 5M10.8 7.5v6.6M7.5 10.8h6.6" />
                </svg>
                <span>Zoom</span>
              </button>
            )}
            <button
              type="button"
              className={"product-image-wishlist" + (isWishlisted ? " on" : "")}
              onClick={toggleWishlist}
              aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
              aria-pressed={isWishlisted}
            >
              {isWishlisted ? "♥" : "♡"}
            </button>
            {discount(item) > 0 && (
              <span className="product-image-offer">{discount(item)}% OFF</span>
            )}
          </div>
          {productViews.length > 1 && (
            <div className="product-view-options" role="group" aria-label="Product image views">
              {productViews.map((view) => (
                <button
                  key={view.id}
                  type="button"
                  className="product-view-option"
                  aria-label={`${view.label} product view`}
                  aria-pressed={selectedView?.id === view.id}
                  onClick={() => setActiveView(view.id)}
                >
                  {view.type === "video" ? (
                    <video
                      src={view.src}
                      muted
                      loop
                      playsInline
                      preload="metadata"
                      aria-hidden="true"
                      onMouseEnter={(event) => event.currentTarget.play().catch(() => {})}
                      onMouseLeave={(event) => event.currentTarget.pause()}
                    />
                  ) : (
                    <img src={view.src} alt="" loading="lazy" decoding="async" />
                  )}
                  <span>{view.label}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="product-info">
          <p className="product-category">
            <span className="product-category-mark" aria-hidden="true">✳</span>
            RAJA GARMENTS <span>·</span> {item.category} COLLECTION
          </p>
          <h1 className="page-title">{item.name}</h1>
          {reviewCount > 0 ? (
            <button type="button" className="product-rating" onClick={reviewsLink}>
              <Stars n={Math.round(averageRating)} />
              <strong>{averageRating.toFixed(1)}</strong>
              <span className="product-review-count">{reviewCount} reviews</span>
            </button>
          ) : (
            <p className="product-new-arrival">New arrival <span>·</span> A fresh find from our collection</p>
          )}

          <div className="product-price-block">
            <div className="product-price-line">
              <p className="price">{inr(item.price)}</p>
              <s>{inr(item.mrp)}</s>
              <em>{discount(item)}% off</em>
            </div>
            <small>Inclusive of all taxes</small>
          </div>

          <p className="product-description-copy">
            {item.description || `A considered piece from our ${item.category.toLowerCase()} collection. Thoughtfully chosen for easy styling and everyday wear.`}
          </p>

          <div className={`product-stock-line${stockStatus.isOutOfStock ? " is-out-of-stock" : ""}`}>
            <span className="stock-indicator" aria-hidden="true" />
            <strong>{stockStatus.label}</strong>
            <span>{stockStatus.isTracked ? stockStatus.isOutOfStock ? "Currently unavailable" : "Ready to ship" : "Ready for a new home"}</span>
          </div>

          <div className="product-color-option">
            <span className="product-option-label">Colour <strong>{selectedColor.name}</strong></span>
            <div className="product-color-options" role="group" aria-label="Select colour">
              {productColors.map((color) => (
                <button
                  key={color.name}
                  type="button"
                  className={"product-color-swatch" + (selectedColor.name === color.name ? " selected" : "")}
                  style={{ "--swatch-color": color.hex }}
                  aria-label={color.name}
                  aria-pressed={selectedColor.name === color.name}
                  title={color.name}
                  onClick={() => setSelectedColor(color)}
                />
              ))}
            </div>
          </div>

          <div className="product-size-heading">
            <span className="product-option-label">Select size <strong>{size}</strong></span>
            <a href="#size-guide">Size guide <span aria-hidden="true">↗</span></a>
          </div>
          <div className="product-size-options" role="group" aria-label="Select size">
            {sizes.map((itemSize) => (
              <button
                key={itemSize}
                type="button"
                className={"product-size-chip" + (itemSize === size ? " selected" : "")}
                aria-pressed={itemSize === size}
                onClick={() => setSize(itemSize)}
              >
                {itemSize}
              </button>
            ))}
          </div>

          <div className="product-purchase-row">
            <div className="product-quantity" aria-label="Quantity">
              <button
                type="button"
                aria-label="Decrease quantity"
                disabled={quantity <= 1}
                onClick={() => setQuantity((value) => Math.max(1, value - 1))}
              >−</button>
              <output aria-live="polite" aria-label="Selected quantity">{quantity}</output>
              <button
                type="button"
                aria-label="Increase quantity"
                disabled={quantity >= maxQuantity}
                onClick={() => setQuantity((value) => Math.min(maxQuantity, value + 1))}
              >+</button>
            </div>
            <button
              type="button"
              className="product-add-button"
              onClick={() => addToCart(selectedItem)}
              disabled={stockStatus.isOutOfStock}
            >
              {stockStatus.isOutOfStock ? "Out of stock" : <>Add to Cart <span aria-hidden="true">→</span></>}
            </button>
            <button
              type="button"
              className="product-buy-button"
              onClick={() => buyNow(selectedItem)}
              aria-label="Buy now"
              disabled={stockStatus.isOutOfStock}
            >
              {stockStatus.isOutOfStock ? "Out of stock" : "Buy now"}
            </button>
          </div>

          <div className="product-promise-row">
            <div><span aria-hidden="true">✦</span><p><strong>Thoughtfully selected</strong><small>Quality you can feel</small></p></div>
            <div><span aria-hidden="true">↗</span><p><strong>Secure checkout</strong><small>Safe, simple payments</small></p></div>
          </div>
        </section>
      </div>

      <section className="product-information" aria-label="Product and delivery information">
        <details open>
          <summary><span>01</span> Product details</summary>
          <div className="product-accordion-content">
            <p>{item.description || `Meet a versatile favourite from the Raja Garments ${item.category.toLowerCase()} collection.`}</p>
            <dl className="product-specifications">
              <div><dt>Category</dt><dd>{item.type || item.category}</dd></div>
              <div><dt>Fabric</dt><dd>{fabric || "Refer to garment label"}</dd></div>
              <div><dt>Material</dt><dd>{material || "Composition details on garment label"}</dd></div>
              <div><dt>Fit</dt><dd>{fit || item.sizeFit || "Designed for comfortable everyday wear"}</dd></div>
              <div><dt>Colour</dt><dd>{selectedColor.name}</dd></div>
              {item.productDetails?.filter(([label]) => !["Fabric", "Fit", "Colour"].includes(label)).map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
            <p className="product-care-note">{item.careInstructions || "For best results, follow the care instructions on the garment label."}</p>
          </div>
        </details>
        <details id="size-guide">
          <summary><span>02</span> Size guide</summary>
          <div className="product-accordion-content">
            <p>Available sizes: <strong>{sizes.join(" · ")}</strong></p>
            <p>Choose your usual size for a familiar fit. If you are between sizes, consider the larger size. For children’s styles, check the age and measurements on the garment label.</p>
          </div>
        </details>
        <details>
          <summary><span>03</span> Shipping &amp; delivery</summary>
          <div className="product-accordion-content">
            <p>Delivery availability and estimated arrival dates are confirmed at checkout for your location. Orders are carefully packed and prepared for dispatch.</p>
            <p>{item.paymentMethods?.join(" · ") || "Secure payment options are shown during checkout."}</p>
          </div>
        </details>
        <details>
          <summary><span>04</span> Returns &amp; exchange</summary>
          <div className="product-accordion-content">
            <p>{item.returnPolicy || "Return and exchange eligibility can vary by style. Please contact Raja Garments before sending an item back; keep the garment unused with its original tags attached."}</p>
          </div>
        </details>
      </section>

      <section className="product-promo-banner">
        <div className="product-promo-mark" aria-hidden="true">✳</div>
        <div>
          <p>THE RAJA EDIT <span>·</span> A LITTLE MORE TO LOVE</p>
          <h2>Find your next forever favourite.</h2>
          <span>Explore the collection and enjoy up to {discount(item)}% off this style.</span>
        </div>
        <button type="button" onClick={() => go("/products?all=1")}>
          Explore the collection <span aria-hidden="true">→</span>
        </button>
      </section>

      {relatedProducts.length > 0 && (
        <section className="related-products" aria-labelledby="related-products-heading">
          <div className="product-section-heading">
            <p>MADE TO GO TOGETHER</p>
            <h2 id="related-products-heading">More from {item.category}</h2>
          </div>
          <div className="related-products-grid">
            {relatedProducts.map((product) => (
              <button
                key={product.id}
                type="button"
                className="related-product-card"
                onClick={() => go(`/products/${product.id}`)}
              >
                <ProductImage
                  src={product.image}
                  srcSet={product.imageSrcSet}
                  sizes="(max-width: 760px) 50vw, 25vw"
                  alt={product.name}
                />
                <span className="related-product-name">{product.name}</span>
                <span className="related-product-price">
                  {inr(product.price)} <s>{inr(product.mrp)}</s>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="product-reviews-section" id="customer-reviews" aria-labelledby="customer-reviews-heading">
        <div className="product-reviews-heading">
          <div>
            <p>NOTES FROM OUR CUSTOMERS</p>
            <h2 id="customer-reviews-heading">Customer reviews</h2>
          </div>
          {reviewCount > 0 && <strong>{averageRating.toFixed(1)} <span>★</span> <small>({reviewCount})</small></strong>}
        </div>
        {customer && <button className="product-review-action" type="button" onClick={() => go("/account?section=reviews")}>Write a review</button>}
        {visibleReviews.length > 0 ? (
          <div className="reviews product-reviews">
            {visibleReviews.map((review, index) => (
              <blockquote key={review.name} className="review">
                <Stars n={review.stars} />
                <p>“{review.text}”</p>
                <cite>{review.name} <span>· {customerReviews.length ? "Verified purchase" : "Customer"}</span></cite>
              </blockquote>
            ))}
          </div>
        ) : (
          <p className="product-no-reviews">Be the first to share your thoughts on this style.</p>
        )}
      </section>

      {zoomOpen && selectedView?.src && (
        <div
          className="product-zoom-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setZoomOpen(false);
          }}
        >
          <section className="product-zoom-dialog" role="dialog" aria-modal="true" aria-label={`${item.name} enlarged image`}>
            <button type="button" aria-label="Close enlarged image" onClick={() => setZoomOpen(false)}>×</button>
            <img src={selectedView.src} alt={`${item.name} — ${selectedView.label} view`} />
          </section>
        </div>
      )}
    </main>
  );
}
