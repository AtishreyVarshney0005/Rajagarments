import { useEffect, useRef, useState } from "react";
import "./Header.css";
import logo from "../assets/logo.jpeg";
import { inr } from "../data.js";
import { ProductImage } from "./ProductImage.jsx";
import { Heart, Menu, Search, ShoppingBag, UserRound, X } from "lucide-react";

export default function Header({ go, cartCount, wishCount, products, customer, onLogout }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeMenu, setActiveMenu] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const searchTriggerRef = useRef(null);
  const searchInputRef = useRef(null);
  const popularSearches = ["Men", "Women", "Kids", "New Born"];

  useEffect(() => {
    if (!searchOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    searchInputRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") setSearchOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      searchTriggerRef.current?.focus();
    };
  }, [searchOpen]);

  const links = [
    {
      label: "Men",
      items: [
        "Shirts",
        "T-Shirts",
        "Kurtas",
        "Ethnic Wear",
        "Jeans",
        "Trousers",
      ],
    },
    {
      label: "Women",
      items: [
        "Sarees",
        "Suits & Sets",
        "Kurtas",
        "Lehengas",
        "Dresses",
        "Tunics",
        "Unstitched Materials",
      ],
    },
    {
      label: "Kids",
      items: ["Boys", "Girls", "Kids Sets", "Kurtas", "Dresses", "Casual Wear"],
    },
    {
      label: "New Born",
      items: ["Bodysuits", "Rompers", "Newborn Sets", "Caps", "Socks"],
    },
    { label: "New In", items: ["Latest Arrivals", "Trending Styles", "Festive Collection"] },
    { label: "Collections", items: ["Wedding", "Festive", "Everyday", "Party Wear"] },
    { label: "Sale", items: ["View All Sale Styles"] },
  ];
  const categoryLabels = ["Men", "Women", "Kids", "New Born"];
  const categoryPath = (label) => {
    if (categoryLabels.includes(label)) {
      return `/products?category=${encodeURIComponent(label)}`;
    }
    return label === "New In" ? "/products?sort=newest" : "/products?all=1";
  };
  const navigate = (path) => {
    setMenuOpen(false);
    setActiveMenu(null);
    setProfileOpen(false);
    setSearchOpen(false);
    setSearchQuery("");
    go(path);
  };
  const searchResults = searchQuery.trim()
    ? products.filter((shirt) =>
      `${shirt.name} ${shirt.type} ${shirt.color.name}`
        .toLowerCase()
        .includes(searchQuery.trim().toLowerCase()),
    )
    : [];
  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery("");
  };
  const signOut = async () => {
    setProfileError("");
    try {
      await onLogout();
      setProfileOpen(false);
    } catch (error) {
      setProfileError(error.message || "Could not sign out. Please try again.");
    }
  };
  const submitSearch = (event) => {
    event.preventDefault();
    const query = searchQuery.trim();
    if (query) navigate(`/products?q=${encodeURIComponent(query)}`);
  };

  return (
    <header className="header">
        <button
          className="menu-toggle"
          onClick={() => setMenuOpen((open) => !open)}
          aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          aria-expanded={menuOpen}
          aria-controls="main-navigation"
        >
          {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>
        <button
          className="brand-lockup"
          onClick={() => navigate("/")}
          aria-label="Raja Garments home"
        >
          <img className="brand-logo" src={logo} alt="" />
          <span className="brand-copy">

          </span>
        </button>
        <nav
          id="main-navigation"
          className={`main-nav${menuOpen ? " open" : ""}`}
          aria-label="Main navigation"
        >
          <div className="nav-item">
            <button className="nav-trigger" onClick={() => navigate("/")}>
              Home
            </button>
          </div>
          {links.map((link) => (
            <div className={`nav-item${activeMenu === link.label ? " expanded" : ""}`} key={link.label}>
              <button
                className="nav-trigger"
                aria-expanded={activeMenu === link.label}
                aria-haspopup="true"
                onClick={() => setActiveMenu(activeMenu === link.label ? null : link.label)}
              >
                {link.label}
              </button>
              <div className="nav-dropdown">
                <span className="nav-dropdown-title">Shop {link.label}</span>
                {link.items.map((item) => (
                  <button key={item} onClick={() => navigate(categoryPath(link.label))}>{item}</button>
                ))}
                <button className="nav-view-all" onClick={() => navigate(categoryPath(link.label))}>
                  View all styles <span aria-hidden="true">→</span>
                </button>
              </div>
            </div>
          ))}
        </nav>
        <div className="header-actions">
          <button
            ref={searchTriggerRef}
            className="icon-btn search-trigger"
            onClick={() => {
              setSearchOpen((open) => !open);
              setSearchQuery("");
              setMenuOpen(false);
              setActiveMenu(null);
            }}
            aria-label={searchOpen ? "Close product search" : "Search products"}
            aria-expanded={searchOpen}
            aria-controls="header-search-panel"
          >
            <Search aria-hidden="true" />
          </button>
          <button
            className={`icon-btn wishlist-trigger${wishCount > 0 ? " has-items" : ""}`}
            onClick={() => navigate("/wishlist")}
            aria-label={wishCount > 0 ? `Open wishlist, ${wishCount} items` : "Open wishlist"}
          >
            <Heart
              className="wishlist-icon"
              aria-hidden="true"
              fill={wishCount > 0 ? "currentColor" : "none"}
            />
            {wishCount > 0 && <i className="badge">{wishCount}</i>}
          </button>
          <button
            className="icon-btn cart-trigger"
            onClick={() => navigate("/cart")}
            aria-label={cartCount > 0 ? `Open cart, ${cartCount} items` : "Open cart"}
          >
            <ShoppingBag className="cart-icon" aria-hidden="true" />
            {cartCount > 0 && <i className="badge">{cartCount}</i>}
          </button>
          <div className="profile-menu-wrap">
            <button
              className="icon-btn profile-trigger"
              onClick={() => setProfileOpen((open) => !open)}
              aria-label="Open account menu"
              aria-expanded={profileOpen}
              aria-controls="profile-menu"
            >
              <UserRound aria-hidden="true" />
            </button>
            {profileOpen && (
              <div className="profile-menu" id="profile-menu">
                <span>YOUR RAJA EDIT</span>
                <strong>{customer ? `Hello, ${customer.name}` : "Make it yours."}</strong>
                {customer && <small className="profile-email">{customer.email}</small>}
                {profileError && <small className="profile-error" role="alert">{profileError}</small>}
                <button type="button" onClick={() => navigate("/account")}>
                  {customer ? "My account" : "Sign in / Sign up"} <span>→</span>
                </button>
                <button type="button" onClick={() => navigate("/wishlist")}>Saved styles <span>♡</span></button>
                <button type="button" onClick={() => navigate("/cart")}>Your shopping bag <span>→</span></button>
                {customer && <button type="button" onClick={signOut}>Sign out <span>↗</span></button>}
              </div>
            )}
          </div>
        </div>
        {searchOpen && (
          <div
            className="search-overlay"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeSearch();
            }}
          >
            <section
              className="header-search-panel"
              id="header-search-panel"
              role="dialog"
              aria-modal="true"
              aria-label="Search products"
            >
              <div className="header-search-heading">
                <div>
                  <span>SEARCH THE COLLECTION</span>
                  <small>Find styles by name, type, or colour</small>
                </div>
                <button
                  className="search-close"
                  type="button"
                  aria-label="Close search"
                  onClick={closeSearch}
                >
                  <X aria-hidden="true" />
                </button>
              </div>
              <form className="header-search-form" role="search" onSubmit={submitSearch}>
                <input
                  ref={searchInputRef}
                  type="search"
                  placeholder="Search products, categories, colours..."
                  aria-label="Search products"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                />
                <button type="submit" aria-label="See all search results">
                  <Search aria-hidden="true" />
                </button>
              </form>
              {searchQuery.trim() ? (
                searchResults.length > 0 ? (
                  <>
                    <div className="header-search-section-title">
                      {searchResults.length} matching {searchResults.length === 1 ? "style" : "styles"}
                    </div>
                    <div className="header-search-results" aria-label="Matching products">
                      {searchResults.slice(0, 6).map((item) => (
                        <button
                          className="header-search-result"
                          key={item.id}
                          onClick={() => navigate(`/products/${item.id}`)}
                        >
                          <div className="header-search-art" aria-hidden="true">
                            <ProductImage src={item.image} alt="" />
                          </div>
                          <span className="header-search-result-info">
                            <b>{item.name}</b>
                            <small>{item.type} · {item.color.name}</small>
                          </span>
                          <strong>{inr(item.price)}</strong>
                        </button>
                      ))}
                    </div>
                    <button className="header-search-view-all" onClick={submitSearch}>
                      View all {searchResults.length} results <span aria-hidden="true">→</span>
                    </button>
                  </>
                ) : (
                  <div className="header-search-empty-state">
                    <strong>No styles found for “{searchQuery.trim()}”</strong>
                    <span>Try a product type, colour, or a shorter search.</span>
                    <button onClick={() => navigate("/products?all=1")}>Browse all products</button>
                  </div>
                )
              ) : (
                <div className="header-search-suggestions">
                  <span className="header-search-section-title">POPULAR SEARCHES</span>
                  <div>
                    {popularSearches.map((term) => (
                      <button key={term} onClick={() => setSearchQuery(term)}>
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </header>
  );
}
