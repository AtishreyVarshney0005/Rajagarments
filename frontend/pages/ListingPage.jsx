import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownWideNarrow,
  ArrowRight,
  Check,
  ChevronDown,
  Grid2X2,
  List,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import ProductCard from "../components/ProductCard.jsx";
import InteractiveRack from "../components/InteractiveRack.jsx";
import { fabricOf, inr, matchesDiscountTier } from "../data.js";
import "./ListingPage.css";

const sortModes = ["popularity", "low", "high", "newest"];
const discountTiers = [30, 40, 50, 60];
const PRODUCT_PAGE_SIZE = 24;

function initialFilters(category = "", minPrice, maxPrice, discountTier = "") {
  return {
    categories: category ? [category] : [],
    sizes: [],
    fabrics: [],
    minPrice,
    maxPrice,
    discount: discountTier,
  };
}

export default function ListingPage({
  go,
  addToCart,
  toggleWishlist,
  wishlist = [],
  initialQuery = "",
  initialCategory = "",
  initialDiscount = "",
  initialSort = "popularity",
  catalogProducts,
}) {
  const selectedDiscount = discountTiers.includes(Number(initialDiscount))
    ? Number(initialDiscount)
    : "";
  const facets = useMemo(() => {
    const categoryCounts = new Map();
    const categoryNames = new Set();
    const availableSizes = new Set();
    const availableFabrics = new Set();
    let lowestPrice = Infinity;
    let highestPrice = -Infinity;

    catalogProducts.forEach((product) => {
      categoryNames.add(product.category);
      categoryCounts.set(product.category, (categoryCounts.get(product.category) || 0) + 1);
      (product.sizes || []).forEach((size) => availableSizes.add(size));
      const fabric = fabricOf(product);
      if (fabric) availableFabrics.add(fabric);
      lowestPrice = Math.min(lowestPrice, product.price);
      highestPrice = Math.max(highestPrice, product.price);
    });

    return {
      categories: [...categoryNames].sort(),
      categoryCounts,
      sizes: [...availableSizes].sort(
        new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare,
      ),
      fabrics: [...new Set([...availableFabrics, "Not specified"])].sort((a, b) => a.localeCompare(b)),
      minPrice: Number.isFinite(lowestPrice) ? lowestPrice : 0,
      maxPrice: Number.isFinite(highestPrice) ? highestPrice : 0,
    };
  }, [catalogProducts]);
  const { categories, categoryCounts, sizes, fabrics, minPrice, maxPrice } = facets;
  const [query, setQuery] = useState(initialQuery);
  const [visibleProductCount, setVisibleProductCount] = useState(PRODUCT_PAGE_SIZE);
  const [sort, setSort] = useState(() =>
    sortModes.includes(initialSort) ? initialSort : "popularity",
  );
  const [viewMode, setViewMode] = useState("grid");
  const [draftFilters, setDraftFilters] = useState(() =>
    initialFilters(initialCategory, minPrice, maxPrice, selectedDiscount),
  );
  const [appliedFilters, setAppliedFilters] = useState(() =>
    initialFilters(initialCategory, minPrice, maxPrice, selectedDiscount),
  );
  const [filtersOpen, setFiltersOpen] = useState(false);

  const products = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();
    const filtered = catalogProducts.filter((product) => {
      const productFabric = fabricOf(product) || "Not specified";
      const matchesSearch =
        !searchTerm ||
        `${product.name} ${product.type} ${product.category} ${product.color?.name || ""} ${productFabric}`
          .toLowerCase()
          .includes(searchTerm);

      return (
        matchesSearch &&
        (!appliedFilters.discount || matchesDiscountTier(product, appliedFilters.discount)) &&
        (!appliedFilters.categories.length ||
          appliedFilters.categories.includes(product.category)) &&
        (!appliedFilters.sizes.length ||
          (product.sizes || []).some((size) => appliedFilters.sizes.includes(size))) &&
        (!appliedFilters.fabrics.length ||
          appliedFilters.fabrics.includes(productFabric)) &&
        product.price >= appliedFilters.minPrice &&
        product.price <= appliedFilters.maxPrice
      );
    });

    const sorters = {
      popularity: (a, b) => b.popularity - a.popularity,
      low: (a, b) => a.price - b.price,
      high: (a, b) => b.price - a.price,
      newest: (a, b) => b.id - a.id,
    };
    return filtered.sort(sorters[sort]);
  }, [appliedFilters, catalogProducts, query, sort]);
  useEffect(() => {
    setVisibleProductCount(PRODUCT_PAGE_SIZE);
  }, [products]);
  const visibleProducts = products.slice(0, visibleProductCount);

  const priceRangeApplied =
    appliedFilters.minPrice !== minPrice || appliedFilters.maxPrice !== maxPrice;
  const filterCount =
    appliedFilters.categories.length +
    appliedFilters.sizes.length +
    appliedFilters.fabrics.length +
    Number(Boolean(appliedFilters.discount)) +
    Number(priceRangeApplied);

  const toggleFilter = (group, value) => {
    setDraftFilters((current) => ({
      ...current,
      [group]: current[group].includes(value)
        ? current[group].filter((item) => item !== value)
        : [...current[group], value],
    }));
  };

  const clearFilters = () => {
    const cleared = initialFilters("", minPrice, maxPrice);
    setDraftFilters(cleared);
    setAppliedFilters(cleared);
  };

  const applyFilters = (event) => {
    event.preventDefault();
    setAppliedFilters(draftFilters);
    setFiltersOpen(false);
  };

  const updateMinimumPrice = (value) => {
    const next = Number(value);
    setDraftFilters((current) => ({
      ...current,
      minPrice: Math.min(next, current.maxPrice),
    }));
  };

  const updateMaximumPrice = (value) => {
    const next = Number(value);
    setDraftFilters((current) => ({
      ...current,
      maxPrice: Math.max(next, current.minPrice),
    }));
  };

  return (
    <main className="store-listing-page">
      <div className="store-catalogue">
        {filtersOpen && (
          <button
            className="store-filter-backdrop"
            type="button"
            aria-label="Close filters"
            onClick={() => setFiltersOpen(false)}
          />
        )}
        <aside
          className={`store-filter-sidebar${filtersOpen ? " is-open" : ""}`}
          aria-label="Product filters"
        >
          <div className="store-filter-header">
            <div>
              <p>REFINE YOUR EDIT</p>
              <h2>Filters</h2>
            </div>
            <button
              className="store-filter-close"
              type="button"
              aria-label="Close filters"
              onClick={() => setFiltersOpen(false)}
            >
              <X aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={applyFilters}>
            <fieldset className="store-filter-group">
              <legend>Category</legend>
              {categories.map((category) => (
                <label className="store-filter-option" key={category}>
                  <input
                    type="checkbox"
                    checked={draftFilters.categories.includes(category)}
                    onChange={() => toggleFilter("categories", category)}
                  />
                  <span className="store-filter-check"><Check aria-hidden="true" /></span>
                  <span>{category}</span>
                  <small>{categoryCounts.get(category) || 0}</small>
                </label>
              ))}
            </fieldset>

            <fieldset className="store-filter-group">
              <legend>Size</legend>
              <div className="store-filter-size-grid">
                {sizes.map((size) => (
                  <label
                    className={`store-size-option${draftFilters.sizes.includes(size) ? " is-selected" : ""}`}
                    key={size}
                  >
                    <input
                      type="checkbox"
                      checked={draftFilters.sizes.includes(size)}
                      onChange={() => toggleFilter("sizes", size)}
                    />
                    <span>{size}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="store-filter-group store-price-filter">
              <legend>Price range</legend>
              <div className="store-price-values">
                <span>{inr(draftFilters.minPrice)}</span>
                <span>{inr(draftFilters.maxPrice)}</span>
              </div>
              <label className="store-range-label">
                <span className="visually-hidden">Minimum price</span>
                <input
                  type="range"
                  min={minPrice}
                  max={maxPrice}
                  step="50"
                  value={draftFilters.minPrice}
                  onChange={(event) => updateMinimumPrice(event.target.value)}
                />
              </label>
              <label className="store-range-label">
                <span className="visually-hidden">Maximum price</span>
                <input
                  type="range"
                  min={minPrice}
                  max={maxPrice}
                  step="50"
                  value={draftFilters.maxPrice}
                  onChange={(event) => updateMaximumPrice(event.target.value)}
                />
              </label>
            </fieldset>

            <fieldset className="store-filter-group">
              <legend>Fabric</legend>
              {fabrics.map((fabric) => (
                <label className="store-filter-option" key={fabric}>
                  <input
                    type="checkbox"
                    checked={draftFilters.fabrics.includes(fabric)}
                    onChange={() => toggleFilter("fabrics", fabric)}
                  />
                  <span className="store-filter-check"><Check aria-hidden="true" /></span>
                  <span>{fabric}</span>
                </label>
              ))}
            </fieldset>

            <div className="store-filter-actions">
              <button className="store-filter-apply" type="submit">
                Apply filters <ArrowRight aria-hidden="true" />
              </button>
              <button
                className="store-filter-clear"
                type="button"
                onClick={clearFilters}
              >
                Clear all
              </button>
            </div>
          </form>
        </aside>

        <section className="store-catalogue-results" aria-label="Products">
          <div className="store-results-toolbar">
            <label className="store-product-search">
              <Search aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search styles, colours..."
                aria-label="Search products"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear product search"
                  onClick={() => setQuery("")}
                >
                  <X aria-hidden="true" />
                </button>
              )}
            </label>
            <button
              className="store-mobile-filter-button"
              type="button"
              onClick={() => setFiltersOpen(true)}
            >
              <SlidersHorizontal aria-hidden="true" />
              Filters{filterCount ? ` (${filterCount})` : ""}
            </button>
            <label className="store-sort-control">
              <ArrowDownWideNarrow aria-hidden="true" />
              <span>Sort by</span>
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value)}
                aria-label="Sort products"
              >
                <option value="popularity">Popularity</option>
                <option value="low">Price: Low to High</option>
                <option value="high">Price: High to Low</option>
                <option value="newest">New Arrivals</option>
              </select>
              <ChevronDown aria-hidden="true" />
            </label>
            <div className="store-view-toggle" role="group" aria-label="Product layout">
              <button
                type="button"
                className={viewMode === "grid" ? "is-active" : ""}
                aria-label="Grid view"
                aria-pressed={viewMode === "grid"}
                onClick={() => setViewMode("grid")}
              >
                <Grid2X2 aria-hidden="true" />
              </button>
              <button
                type="button"
                className={viewMode === "list" ? "is-active" : ""}
                aria-label="List view"
                aria-pressed={viewMode === "list"}
                onClick={() => setViewMode("list")}
              >
                <List aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="store-results-summary">
            <p>
              Showing <strong>{visibleProducts.length}</strong> of {products.length} matching styles
            </p>
            {filterCount > 0 && (
              <button type="button" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>

          {products.length ? (
            <div className={`store-product-grid${viewMode === "list" ? " is-list-view" : ""}`}>
              {visibleProducts.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  go={go}
                  addToCart={addToCart}
                  toggleWishlist={() => toggleWishlist(product.id)}
                  isWishlisted={wishlist.includes(product.id)}
                  imageLoading={index < 4 ? "eager" : "lazy"}
                  imagePriority={index === 0}
                />
              ))}
            </div>
          ) : (
            <div className="store-empty-results">
              <span aria-hidden="true">✳</span>
              <h2>No styles found just yet</h2>
              <p>Try changing your search or clearing one of the selected filters.</p>
              <button type="button" onClick={clearFilters}>Clear filters</button>
            </div>
          )}
          {visibleProducts.length < products.length && (
            <button
              className="store-load-more"
              type="button"
              onClick={() => setVisibleProductCount((count) => count + PRODUCT_PAGE_SIZE)}
            >
              Load more styles
            </button>
          )}
        </section>
      </div>
      {products.length > 0 && (
        <InteractiveRack
          products={products}
          addToCart={addToCart}
        />
      )}
    </main>
  );
}
