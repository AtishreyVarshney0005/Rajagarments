export function ProductImage({
  src,
  srcSet,
  sizes,
  alt,
  className = "",
  loading = "lazy",
  fetchPriority,
}) {
  return (
    <div
      className={`product-image ${className}`.trim()}
      role={src ? undefined : "img"}
      aria-label={src ? undefined : `${alt} photo coming soon`}
    >
      {src ? (
        <img
          src={src}
          srcSet={srcSet || undefined}
          sizes={sizes}
          alt={alt}
          loading={loading}
          decoding="async"
          fetchpriority={fetchPriority}
        />
      ) : (
        <div className="product-image-placeholder" aria-hidden="true">
          <span className="product-image-monogram">RG</span>
          <span className="product-image-caption">Product photo coming soon</span>
        </div>
      )}
    </div>
  );
}
