import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, ShoppingBag, X } from "lucide-react";
import { COLORS, inr, stockStatusFor } from "../data.js";
import "./InteractiveRack.css";

const RACK_SIZES = ["XS", "S", "M", "L", "XL"];

function getProductColors(product) {
  const colors = product.availableColors?.length ? product.availableColors : COLORS;
  return colors.filter((color) => color?.name && color?.hex);
}

function hasStaticImageOnly(product) {
  const image = product.images?.front || product.image;
  return Boolean(image && !product.video && !/\.gif(?:[?#]|$)/i.test(image));
}

function ProductMedia({ product, className, alt = "", loading = "lazy", sizes }) {
  const source = product.video || product.images?.front || product.image;
  const isVideo = Boolean(product.video) && !/\.(gif|webp)(?:[?#]|$)/i.test(product.video);
  const poster = product.images?.front || product.image || undefined;
  const srcSet = product.video
    ? undefined
    : source === product.image
      ? product.imageSrcSet
      : product.imageSrcSets?.front;

  if (isVideo) {
    return (
      <video
        className={className}
        src={source}
        poster={poster}
        muted
        autoPlay
        loop
        playsInline
        preload="metadata"
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : "true"}
      />
    );
  }

  return (
    <img
      className={className}
      src={source}
      srcSet={srcSet}
      sizes={sizes}
      alt={alt}
      loading={loading}
      decoding="async"
    />
  );
}

function ProductDialog({ product, onClose, onChangeProduct, addToCart }) {
  const colors = getProductColors(product);
  const [selectedColor, setSelectedColor] = useState(
    colors.find((color) => color.name === product.color?.name) || colors[0],
  );
  const [selectedSize, setSelectedSize] = useState("M");
  const [added, setAdded] = useState(false);
  const stockStatus = stockStatusFor(product);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") onChangeProduct(-1);
      if (event.key === "ArrowRight") onChangeProduct(1);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, onChangeProduct]);

  const handleAddToBag = () => {
    addToCart({
      ...product,
      size: selectedSize,
      color: selectedColor,
      quantity: 1,
    });
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1500);
  };

  return (
    <div
      className="rack-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="rack-product-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`${product.name} product details`}
      >
        <button className="rack-dialog-close" type="button" onClick={onClose} aria-label="Close product details">
          <X aria-hidden="true" />
        </button>
        <div className="rack-dialog-image">
          <ProductMedia
            product={product}
            className="rack-dialog-media"
            alt={`${product.name} product preview`}
            sizes="(max-width: 760px) 100vw, 52vw"
            loading="eager"
          />
          <button
            className="rack-dialog-nav rack-dialog-prev"
            type="button"
            onClick={() => onChangeProduct(-1)}
            aria-label="Previous product"
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <button
            className="rack-dialog-nav rack-dialog-next"
            type="button"
            onClick={() => onChangeProduct(1)}
            aria-label="Next product"
          >
            <ArrowRight aria-hidden="true" />
          </button>
        </div>
        <div className="rack-dialog-info">
          <p className="rack-dialog-eyebrow">{product.category} · THE RAJA EDIT</p>
          <h2>{product.name}</h2>
          <p className="rack-dialog-price">{inr(product.price)} <s>{inr(product.mrp)}</s></p>
          <p className="rack-dialog-description">
            {product.description || `A considered piece from our ${product.category.toLowerCase()} collection, made for effortless everyday style.`}
          </p>
          <p className={`rack-dialog-stock${stockStatus.isOutOfStock ? " is-out-of-stock" : ""}`}>
            <span aria-hidden="true" />
            {stockStatus.label}
          </p>

          <div className="rack-dialog-option">
            <span>Colour <strong>{selectedColor?.name}</strong></span>
            <div className="rack-dialog-colors" role="group" aria-label="Select colour">
              {colors.map((color) => (
                <button
                  key={color.name}
                  type="button"
                  className={`rack-color-swatch${selectedColor?.name === color.name ? " is-selected" : ""}`}
                  style={{ "--swatch-color": color.hex }}
                  title={color.name}
                  aria-label={color.name}
                  aria-pressed={selectedColor?.name === color.name}
                  onClick={() => setSelectedColor(color)}
                />
              ))}
            </div>
          </div>

          <div className="rack-dialog-option">
            <span>Size <strong>{selectedSize}</strong></span>
            <div className="rack-dialog-sizes" role="group" aria-label="Select size">
              {RACK_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  className={selectedSize === size ? "is-selected" : ""}
                  aria-pressed={selectedSize === size}
                  onClick={() => setSelectedSize(size)}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <button
            className={`rack-add-button${added ? " is-added" : ""}`}
            type="button"
            onClick={handleAddToBag}
            disabled={stockStatus.isOutOfStock}
          >
            <ShoppingBag aria-hidden="true" />
            {stockStatus.isOutOfStock ? "Out of stock" : added ? "Added to bag" : "Add to bag"}
            {!stockStatus.isOutOfStock && <span>{inr(product.price)}</span>}
          </button>
          <p className="rack-dialog-assurance">Complimentary delivery · Easy returns</p>
        </div>
      </section>
    </div>
  );
}

export default function InteractiveRack({ products, addToCart }) {
  const hasProductMedia = (product) =>
    Boolean(product.video || product.images?.front || product.image);
  const categoryPicks = ["Women", "Men", "Kids", "New Born"].flatMap((category) =>
    products.filter((product) => product.category === category && hasProductMedia(product)).slice(0, 2),
  );
  const rackProducts = [
    ...categoryPicks,
    ...products.filter((product) => hasProductMedia(product) && !categoryPicks.some((picked) => picked.id === product.id)),
  ].slice(0, 10);
  const [activeIndex, setActiveIndex] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [hoverPreview, setHoverPreview] = useState(null);
  const [hoverPreviewVisible, setHoverPreviewVisible] = useState(false);
  const [isTapPreview, setIsTapPreview] = useState(false);
  const [hoverPreviewPosition, setHoverPreviewPosition] = useState({ left: 14, top: 14 });
  const railRef = useRef(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const hoverPreviewTimerRef = useRef(0);
  const hoverPreviewAnchorRef = useRef(null);
  const hoverPreviewRef = useRef(null);
  const tapPreviewRef = useRef(false);
  const scrollLeaveRef = useRef(false);
  const activeProduct = activeIndex === null ? null : rackProducts[activeIndex];
  const changeProduct = (direction) => {
    setActiveIndex((index) => (index + direction + rackProducts.length) % rackProducts.length);
  };

  useEffect(() => () => {
    window.clearTimeout(hoverPreviewTimerRef.current);
  }, []);

  const startRackDrag = (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScroll: event.currentTarget.scrollLeft,
      moved: false,
    };
  };

  const moveRackDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const distance = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(distance) < 6) return;
    if (!drag.moved) {
      drag.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setIsDragging(true);
    }
    event.currentTarget.scrollLeft = drag.startScroll - distance;
    event.preventDefault();
  };

  const finishRackDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!drag.moved) return;
    setIsDragging(false);
    suppressClickRef.current = true;
    window.setTimeout(() => { suppressClickRef.current = false; }, 0);
  };

  const handleRackKeyDown = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    railRef.current?.scrollBy({
      left: event.key === "ArrowRight" ? 220 : -220,
      behavior: "smooth",
    });
  };

  const handleRackWheel = (event) => {
    if (hoverPreviewVisible && event.deltaY !== 0) {
      scrollLeaveRef.current = true;
    }
  };

  const updateHoverPreviewPosition = (target, pinBelowHanger = false) => {
    if (pinBelowHanger) {
      const hanger = target.querySelector(".rack-hanger");
      const bounds = (hanger || target).getBoundingClientRect();
      const previewWidth = Math.min(220, window.innerWidth - 28);
      const previewHeight = Math.min(260, window.innerHeight - 28);
      const belowTop = bounds.bottom + 8;
      const top = belowTop + previewHeight <= window.innerHeight - 14
        ? belowTop
        : Math.max(14, bounds.top - previewHeight - 8);
      setHoverPreviewPosition({
        left: Math.max(
          14,
          Math.min(
            bounds.left + (bounds.width - previewWidth) / 2,
            window.innerWidth - previewWidth - 14,
          ),
        ),
        top,
      });
      return;
    }

    const garmentImage = target.querySelector(".rack-garment-image");
    const bounds = (garmentImage || target).getBoundingClientRect();
    const previewWidth = Math.min(260, window.innerWidth - 28);
    const previewHeight = Math.min(320, window.innerHeight - 28);
    setHoverPreviewPosition({
      left: Math.max(
        14,
        Math.min(
          bounds.left + (bounds.width - previewWidth) / 2,
          window.innerWidth - previewWidth - 14,
        ),
      ),
      top: Math.max(
        14,
        Math.min(
          bounds.top + (bounds.height - previewHeight) / 2,
          window.innerHeight - previewHeight - 14,
        ),
      ),
    });
  };

  const showHoverPreview = (product, target, pinBelowHanger = false) => {
    window.clearTimeout(hoverPreviewTimerRef.current);
    scrollLeaveRef.current = false;
    tapPreviewRef.current = pinBelowHanger;
    setIsTapPreview(pinBelowHanger);
    hoverPreviewAnchorRef.current = target;
    updateHoverPreviewPosition(target, pinBelowHanger);
    setHoverPreview(product);
    setHoverPreviewVisible(true);
  };

  const handleRackScroll = () => {
    if (hoverPreviewVisible && hoverPreviewAnchorRef.current) {
      scrollLeaveRef.current = true;
      updateHoverPreviewPosition(
        hoverPreviewAnchorRef.current,
        tapPreviewRef.current,
      );
    }
  };

  const hideHoverPreview = (event) => {
    if (event?.type === "mouseleave" && scrollLeaveRef.current) return;
    if (tapPreviewRef.current) return;
    scrollLeaveRef.current = false;
    setHoverPreviewVisible(false);
    window.clearTimeout(hoverPreviewTimerRef.current);
    hoverPreviewTimerRef.current = window.setTimeout(
      () => {
        setHoverPreview(null);
        hoverPreviewAnchorRef.current = null;
      },
      260,
    );
  };

  useEffect(() => {
    if (!hoverPreviewVisible) return undefined;
    const handlePageScroll = () => {
      const anchor = hoverPreviewAnchorRef.current;
      if (!anchor) return;
      scrollLeaveRef.current = true;
      updateHoverPreviewPosition(anchor, tapPreviewRef.current);
    };
    const handlePointerMove = (event) => {
      if (!scrollLeaveRef.current || event.pointerType === "touch") return;
      scrollLeaveRef.current = false;
      const anchor = hoverPreviewAnchorRef.current;
      if (anchor && !anchor.matches(":hover")) hideHoverPreview();
    };
    window.addEventListener("scroll", handlePageScroll, { passive: true });
    window.addEventListener("pointermove", handlePointerMove);
    return () => {
      window.removeEventListener("scroll", handlePageScroll);
      window.removeEventListener("pointermove", handlePointerMove);
    };
  }, [hoverPreviewVisible]);

  useEffect(() => {
    if (!isTapPreview) return undefined;
    const handleOutsideTap = (event) => {
      if (!(event.target instanceof Element)) return;
      if (
        hoverPreviewAnchorRef.current?.contains(event.target) ||
        hoverPreviewRef.current?.contains(event.target) ||
        event.target.closest(".rack-garment")
      ) return;
      tapPreviewRef.current = false;
      setIsTapPreview(false);
      hideHoverPreview();
    };
    document.addEventListener("pointerdown", handleOutsideTap);
    return () => document.removeEventListener("pointerdown", handleOutsideTap);
  }, [isTapPreview]);

  useEffect(() => {
    if (!isTapPreview) return undefined;
    const repositionPreview = () => {
      if (hoverPreviewAnchorRef.current) {
        updateHoverPreviewPosition(hoverPreviewAnchorRef.current, true);
      }
    };
    window.addEventListener("resize", repositionPreview);
    return () => window.removeEventListener("resize", repositionPreview);
  }, [isTapPreview]);

  if (!rackProducts.length) return null;

  return (
    <section className="interactive-rack" aria-labelledby="interactive-rack-title">
      <div className="rack-heading">
        <div>
          <p className="rack-eyebrow">THE NEW SEASON · RAJA GARMENTS</p>
          <h2 id="interactive-rack-title">Find your <em>favourite.</em></h2>
        </div>
        <p>Take a closer look. Every piece has a story.</p>
      </div>
      <div className="rack-collection-note"><span /> DRAG TO BROWSE <span /></div>
      <div
        ref={railRef}
        className={`rack-rail${isDragging ? " is-dragging" : ""}`}
        role="group"
        aria-label="Scrollable clothing collection"
        tabIndex={0}
        onPointerDown={startRackDrag}
        onPointerMove={moveRackDrag}
        onPointerUp={finishRackDrag}
        onPointerCancel={finishRackDrag}
        onKeyDown={handleRackKeyDown}
        onWheel={handleRackWheel}
        onScroll={handleRackScroll}
      >
        <div className="rack-track">
          <div className="rack-bar" aria-hidden="true"><span /></div>
          {rackProducts.map((product, index) => {
            const color = product.color?.hex || "#a99c8b";
            return (
              <button
                className={`rack-garment${hasStaticImageOnly(product) ? " has-static-image" : ""}`}
                key={product.id}
                type="button"
                style={{ "--rack-index": index }}
                onClick={(event) => {
                  if (suppressClickRef.current) {
                    event.preventDefault();
                    return;
                  }
                  if (window.matchMedia("(hover: none)").matches) {
                    showHoverPreview(product, event.currentTarget, true);
                    return;
                  }
                  setActiveIndex(index);
                }}
                onMouseEnter={(event) => {
                  if (window.matchMedia("(hover: hover)").matches) {
                    showHoverPreview(product, event.currentTarget);
                  }
                }}
                onMouseLeave={hideHoverPreview}
                onFocus={(event) => {
                  if (window.matchMedia("(hover: hover)").matches) {
                    showHoverPreview(product, event.currentTarget);
                  }
                }}
                onBlur={(event) => {
                  if (!event.currentTarget.matches(":hover")) {
                    hideHoverPreview();
                  }
                }}
                aria-label={`View ${product.name}, ${inr(product.price)}`}
              >
                <span className="rack-hanger" aria-hidden="true"><i /></span>
                <span className="rack-garment-image" style={{ "--garment-color": color }}>
                  <ProductMedia
                    product={product}
                    sizes="(max-width: 760px) 36vw, 20vw"
                  />
                </span>
                <span className="rack-garment-copy">
                  <small>{product.category}</small>
                  <strong>{product.name}</strong>
                  <span>{inr(product.price)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="rack-footer">
        <span>01 — {String(rackProducts.length).padStart(2, "0")} / CURATED FOR YOU</span>
        <span>HOVER TO DISCOVER · SELECT TO SHOP</span>
      </div>
      {createPortal(
        <div
          ref={hoverPreviewRef}
          className={`rack-hover-preview${hoverPreviewVisible ? " is-visible" : ""}${isTapPreview ? " is-pinned" : ""}`}
          style={{
            left: `${hoverPreviewPosition.left}px`,
            top: `${hoverPreviewPosition.top}px`,
          }}
          role="status"
          aria-live="polite"
          aria-hidden={!hoverPreviewVisible}
        >
          {hoverPreview && (
            <ProductMedia
              product={hoverPreview}
              alt={`${hoverPreview.name} preview`}
              sizes="(max-width: 760px) 70vw, 360px"
            />
          )}
        </div>,
        document.body,
      )}
      {activeProduct && (
        createPortal(
          <ProductDialog
            key={activeProduct.id}
            product={activeProduct}
            onClose={() => setActiveIndex(null)}
            onChangeProduct={changeProduct}
            addToCart={addToCart}
          />,
          document.body,
        )
      )}
    </section>
  );
}
