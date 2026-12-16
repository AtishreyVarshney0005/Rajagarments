import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import "./App.css";
import Footer from "./components/Footer.jsx";
import Header from "./components/Header.jsx";
import HomeHero from "./pages/HomeHero.jsx";
import { isStorefrontProduct, SHIRTS } from "./data.js";
import { HANGER_BOOTSTRAP_PRODUCTS } from "./hangerSeedProducts.js";
import { DEFAULT_CAROUSEL_SLIDES } from "./homeCarousel.js";
import {
  getStorefrontCatalog,
  getStorefrontCarousel,
  getCurrentCustomer,
  getCustomerAccountData,
  loginCustomer,
  logoutCustomer,
  addRecentlyViewedProduct,
  saveCustomerWishlist,
  saveAdminCarousel,
  saveAdminProducts,
  createAdminProduct,
  updateAdminProduct,
  signupCustomer,
} from "./adminApi.js";
import "./Motion.css";

const CartPage = lazy(() => import("./pages/CartPage.jsx"));
const HomePage = lazy(() => import("./pages/HomePage.jsx"));
const Rail = lazy(() => import("./components/Rail.jsx"));
const ListingPage = lazy(() => import("./pages/ListingPage.jsx"));
const ProductPage = lazy(() => import("./pages/ProductPage.jsx"));
const WishlistPage = lazy(() => import("./pages/WishlistPage.jsx"));
const AccountPage = lazy(() => import("./pages/AccountPage.jsx"));
const CheckoutPage = lazy(() => import("./pages/CheckoutPage.jsx"));
const OrderSuccessPage = lazy(() => import("./pages/OrderSuccessPage.jsx"));
const AdminPage = lazy(() => import("./pages/AdminPage.jsx"));

const LOCAL_PRODUCTS_BY_ID = new Map(SHIRTS.map((product) => [product.id, product]));
const LOCAL_CAROUSEL_BY_ID = new Map(DEFAULT_CAROUSEL_SLIDES.map((slide) => [slide.id, slide]));
const RAIL_CATEGORIES = new Set(["Men", "Women", "Kids", "New Born"]);

function getLocalWishlist() {
  try {
    const saved = JSON.parse(window.localStorage.getItem("raja-wishlist") || "[]");
    return Array.isArray(saved) ? saved.map(Number).filter(Number.isSafeInteger) : [];
  } catch (error) {
    console.error("Could not read the local wishlist.", error);
    return [];
  }
}

function resolveBundledProductImages(products) {
  return products.map((product) => {
    const localProduct = LOCAL_PRODUCTS_BY_ID.get(product.id);
    const isBundledImage = Boolean(localProduct) &&
      (/^\/src\/assets\//.test(product.image || "") || /^\/assets\//.test(product.image || ""));
    const image = isBundledImage
      ? localProduct?.image || product.image
      : product.image;
    const images = Object.fromEntries(Object.entries(product.images || {}).map(([angle, source]) => [
      angle,
      source?.startsWith("/src/assets/") ||
      (isBundledImage && source?.startsWith("/assets/"))
        ? localProduct?.images?.[angle] || image
        : source,
    ]));
    const imageSrcSet = isBundledImage
      ? localProduct?.imageSrcSet
      : product.imageSrcSet;
    const imageSrcSets = isBundledImage
      ? localProduct?.imageSrcSets
      : product.imageSrcSets;
    return {
      ...product,
      image,
      ...(imageSrcSet ? { imageSrcSet } : {}),
      ...(imageSrcSets ? { imageSrcSets } : {}),
      ...(Object.keys(images).length ? { images } : {}),
    };
  });
}

function resolveBundledCarouselImages(slides) {
  return slides.map((slide) => {
    if (
      !slide.image?.startsWith("/src/assets/") &&
      !slide.image?.startsWith("/assets/")
    ) return slide;
    const localSlide = LOCAL_CAROUSEL_BY_ID.get(slide.id);
    return localSlide
      ? { ...slide, image: localSlide.image, srcSet: localSlide.srcSet }
      : slide;
  });
}

function getPage(path) {
  if (path === "/admin") return "admin";
  if (path === "/rail") return "rail";
  if (path === "/cart") return "cart";
  if (path === "/order-success") return "order-success";
  if (path === "/wishlist") return "wishlist";
  if (path === "/account") return "account";
  if (path === "/checkout") return "checkout";
  if (path.startsWith("/products/")) return "product";
  if (path === "/products") return "products";
  return "home";
}

export default function App() {
  const [path, setPath] = useState(
    `${window.location.pathname}${window.location.search}`,
  );
  const [cart, setCart] = useState([]);
  const [wishlist, setWishlist] = useState(getLocalWishlist);
  const [products, setProducts] = useState([]);
  const [carouselSlides, setCarouselSlides] = useState(DEFAULT_CAROUSEL_SLIDES);
  const [homeContentReady, setHomeContentReady] = useState(false);
  const [customer, setCustomer] = useState(null);
  const [appError, setAppError] = useState("");
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const storefrontProducts = useMemo(
    () => products.filter(isStorefrontProduct),
    [products],
  );
  useEffect(() => {
    let active = true;
    getStorefrontCatalog()
      .then((catalog) => {
        if (!active) return;
        if (!Array.isArray(catalog.products)) {
          throw new Error("The storefront catalogue response is invalid.");
        }
        const resolvedProducts = resolveBundledProductImages(catalog.products);
        setProducts(resolvedProducts);
        if (resolvedProducts.length) {
          const availableIds = new Set(resolvedProducts.map((product) => product.id));
          setWishlist((current) => current.filter((id) => availableIds.has(id)));
        }
        setCatalogLoaded(true);
      })
      .catch((error) => {
        if (!active) return;
        console.error("Could not load the storefront catalogue.", error);
        setAppError(`The storefront catalogue could not be loaded: ${error.message}`);
        setCatalogLoaded(true);
      });
    getStorefrontCarousel()
      .then((slides) => {
        if (!active || !Array.isArray(slides) || !slides.length) return;
        setCarouselSlides(resolveBundledCarouselImages(slides));
      })
      .catch((error) => console.error("Could not load the storefront carousel.", error));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!catalogLoaded) return undefined;
    let active = true;
    getCurrentCustomer()
      .then(async ({ customer: currentCustomer }) => {
        if (!active || !currentCustomer) return;
        const account = await getCustomerAccountData();
        if (!active) return;
        const savedIds = getLocalWishlist();
        const availableIds = new Set(storefrontProducts.map((product) => product.id));
        const ids = [...new Set([
          ...account.wishlist.map((product) => product.id)
            .filter((id) => !storefrontProducts.length || availableIds.has(id)),
          ...savedIds.filter((id) => !storefrontProducts.length || availableIds.has(id)),
        ])];
        if (ids.length !== account.wishlist.length) await saveCustomerWishlist(ids);
        if (!active) return;
        setWishlist(ids);
        setCustomer(account.customer);
      })
      .catch((error) => console.error("Could not load the customer account.", error));
    return () => {
      active = false;
    };
  }, [catalogLoaded, storefrontProducts]);

  useEffect(() => {
    try {
      window.localStorage.setItem("raja-wishlist", JSON.stringify(wishlist));
    } catch (error) {
      console.error("Could not save the local wishlist.", error);
    }
  }, [wishlist]);

  useEffect(() => {
    const handlePopState = () =>
      setPath(`${window.location.pathname}${window.location.search}`);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigate = (nextPath) => {
    if (nextPath === path) return;
    window.history.pushState({}, "", nextPath);
    setPath(`${window.location.pathname}${window.location.search}`);
    window.scrollTo(0, 0);
  };
  const scheduleHomeContent = () => {
    const renderHomeContent = () => setHomeContentReady(true);
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(renderHomeContent, { timeout: 1000 });
      return;
    }
    window.setTimeout(renderHomeContent, 0);
  };
  const saveProducts = async (nextProducts) => {
    const savedProducts = await saveAdminProducts(nextProducts);
    const resolvedProducts = resolveBundledProductImages(savedProducts);
    setProducts(resolvedProducts);
    return resolvedProducts;
  };
  const saveProduct = async (product, id) => {
    const savedProduct = id
      ? await updateAdminProduct(id, product)
      : await createAdminProduct(product);
    const [resolvedProduct] = resolveBundledProductImages([savedProduct]);
    setProducts((current) => {
      const exists = current.some((item) => item.id === resolvedProduct.id);
      return exists
        ? current.map((item) => item.id === resolvedProduct.id ? resolvedProduct : item)
        : [...current, resolvedProduct];
    });
    return resolvedProduct;
  };
  const saveCarousel = async (nextSlides) => {
    if (nextSlides.length < 1 || nextSlides.length > 8) {
      throw new Error("The homepage carousel must contain between 1 and 8 images.");
    }
    const savedSlides = await saveAdminCarousel(nextSlides);
    const resolvedSlides = resolveBundledCarouselImages(savedSlides);
    setCarouselSlides(resolvedSlides);
    return resolvedSlides;
  };

  const pathname = path.split("?")[0];
  const searchParams = new URLSearchParams(path.split("?")[1] || "");
  const searchQuery = searchParams.get("q") || "";
  const showAllProducts = searchParams.get("all") === "1";
  const selectedCategory = searchParams.get("category") || "";
  const isRailCategory = RAIL_CATEGORIES.has(selectedCategory);
  const selectedDiscount = searchParams.get("off") || "";
  const completedOrderNumber = searchParams.get("order") || "";
  const initialSort = searchParams.get("sort") || "";
  const page = getPage(pathname);
  const isAuthPage = page === "account" && !customer;
  const productId = Number(pathname.split("/").pop());
  const product = storefrontProducts.find((shirt) => shirt.id === productId) || storefrontProducts[0] || null;
  const wishlistItems = storefrontProducts.filter((shirt) => wishlist.includes(shirt.id));

  useEffect(() => {
    const titles = {
      home: "Raja Garments | Premium Family Clothing in Sira, Karnataka",
      rail: `${selectedCategory || "Clothing"} Rail | Raja Garments`,
      products: selectedCategory
        ? `${selectedCategory} Clothing | Raja Garments`
        : "Shop Family Clothing | Raja Garments",
      product: product ? `${product.name} | Raja Garments` : "Product | Raja Garments",
      cart: "Shopping Bag | Raja Garments",
      checkout: "Checkout | Raja Garments",
      account: "Your Account | Raja Garments",
      wishlist: "Your Wishlist | Raja Garments",
      "order-success": "Order Confirmed | Raja Garments",
      admin: "Admin | Raja Garments",
    };
    document.title = titles[page] || titles.home;
    const description = page === "product" && product
      ? product.description || `Shop ${product.name} from the Raja Garments ${product.category} collection.`
      : page === "product"
        ? "Browse the latest clothing collection at Raja Garments."
      : page === "products"
        ? `Shop ${selectedCategory ? `${selectedCategory.toLowerCase()} ` : ""}clothing and discover everyday favourites and occasionwear at Raja Garments.`
        : page === "rail"
          ? `Explore the ${selectedCategory.toLowerCase()} clothing rail at Raja Garments.`
        : "Discover thoughtfully selected clothing for the whole family at Raja Garments in Sira, Karnataka. Shop everyday favourites and occasionwear with easy returns and secure checkout.";
    document.querySelector('meta[name="description"]').content = description.slice(0, 160);
    document.querySelector('meta[property="og:title"]').content = document.title;
    document.querySelector('meta[property="og:description"]').content = description.slice(0, 160);
    const canonicalPath = page === "products" && selectedCategory
      ? `/products?category=${encodeURIComponent(selectedCategory)}`
      : page === "rail" && isRailCategory
        ? `/rail?category=${encodeURIComponent(selectedCategory)}`
        : pathname;
    const canonicalUrl = new URL(canonicalPath, window.location.origin).href;
    document.querySelector('link[rel="canonical"]').href = canonicalUrl;
    document.querySelector('meta[property="og:url"]').content = canonicalUrl;
    document.querySelector('meta[name="robots"]').content =
      ["cart", "checkout", "account", "wishlist", "order-success", "admin"].includes(page)
        ? "noindex, nofollow"
        : "index, follow";
  }, [isRailCategory, page, pathname, product?.id, product?.name, product?.description, product?.category, selectedCategory]);

  const addToCart = (item) => {
    setCart((items) => [...items, { ...item, lineId: `${item.id}-${Date.now()}` }]);
  };

  const buyNow = (item) => {
    addToCart(item);
    navigate("/cart");
  };

  const toggleWishlist = async (itemOrId) => {
    const itemId = typeof itemOrId === "number" ? itemOrId : itemOrId.id;
    const next = wishlist.includes(itemId)
      ? wishlist.filter((id) => id !== itemId)
      : [...wishlist, itemId];
    if (customer) {
      try {
        await saveCustomerWishlist(next);
      } catch (error) {
        setAppError(error.message || "Could not save your wishlist.");
        return;
      }
    }
    setAppError("");
    setWishlist(next);
  };

  const updateCartQuantity = (lineId, quantity) => {
    setCart((items) =>
      items.map((item) =>
        item.lineId === lineId
          ? { ...item, quantity: Math.max(1, Math.min(10, quantity)) }
          : item,
      ),
    );
  };
  const signInCustomer = async (credentials) => {
    const result = await loginCustomer(credentials);
    setCustomer(result.customer);
    try {
      const account = await getCustomerAccountData();
      const localIds = getLocalWishlist();
      const availableIds = new Set(storefrontProducts.map((product) => product.id));
      const remoteIds = account.wishlist.map((product) => product.id);
      const ids = [...new Set([
        ...remoteIds.filter((id) => !storefrontProducts.length || availableIds.has(id)),
        ...localIds.filter((id) => availableIds.has(id)),
      ])];
      if (ids.length !== remoteIds.length) await saveCustomerWishlist(ids);
      setWishlist(ids);
      setCustomer(account.customer || result.customer);
    } catch (error) {
      setAppError(`Signed in, but account data could not be synchronized: ${error.message}`);
    }
    if (new URLSearchParams(window.location.search).get("next") === "/checkout") navigate("/checkout");
  };
  const createCustomer = async (details) => {
    const result = await signupCustomer(details);
    setCustomer(result.customer);
    try {
      const account = await getCustomerAccountData();
      const localIds = getLocalWishlist();
      const availableIds = new Set(storefrontProducts.map((product) => product.id));
      const remoteIds = account.wishlist.map((product) => product.id);
      const ids = [...new Set([
        ...remoteIds.filter((id) => !storefrontProducts.length || availableIds.has(id)),
        ...localIds.filter((id) => availableIds.has(id)),
      ])];
      if (ids.length !== remoteIds.length) await saveCustomerWishlist(ids);
      setWishlist(ids);
      setCustomer(account.customer || result.customer);
    } catch (error) {
      setAppError(`Account created, but wishlist sync failed: ${error.message}`);
    }
    if (new URLSearchParams(window.location.search).get("next") === "/checkout") navigate("/checkout");
  };
  const signOutCustomer = async () => {
    await logoutCustomer();
    window.localStorage.removeItem("raja-wishlist");
    setWishlist([]);
    setCustomer(null);
  };

  useEffect(() => {
    if (page === "product" && customer && Number.isSafeInteger(productId)) {
      addRecentlyViewedProduct(productId)
        .catch((error) => console.error("Could not save recently viewed product.", error));
    }
  }, [customer?.id, page, productId]);

  useEffect(() => {
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) return undefined;

    const selector = [
      ".app main > *:not(.store-home-hero)",
      ".app main [class*='-grid'] > *",
      ".app .account-order-list > .account-order-card",
      ".admin-shell .admin-content > *",
      ".admin-shell .admin-content [class*='-grid'] > *",
    ].join(", ");
    const staggeredParentSelector = "[class*='-grid'], .account-order-list";
    const observedTargets = new WeakSet();
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        entry.target.classList.add("scroll-reveal");
        if (!entry.isIntersecting) return;
        requestAnimationFrame(() => entry.target.classList.add("is-visible"));
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.01, rootMargin: "0px 0px -32px 0px" });
    const observeContent = (node) => {
      if (!(node instanceof Element)) return;
      const targets = [];
      if (node.matches(selector)) targets.push(node);
      targets.push(...node.querySelectorAll(selector));
      targets.forEach((target) => {
        if (observedTargets.has(target)) return;
        observedTargets.add(target);
        const parent = target.parentElement;
        if (parent && parent.matches(staggeredParentSelector)) {
          const index = Array.prototype.indexOf.call(parent.children, target);
          target.style.setProperty("--scroll-reveal-delay", `${Math.min(index * 60, 300)}ms`);
        }
        revealObserver.observe(target);
      });
    };
    const contentObserver = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => mutation.addedNodes.forEach(observeContent));
    });

    observeContent(document.documentElement);
    contentObserver.observe(document.body, { childList: true, subtree: true });

    return () => {
      contentObserver.disconnect();
      revealObserver.disconnect();
    };
  }, []);

  if (page === "admin") {
    return (
      <Suspense fallback={<main className="app-route-loading" aria-busy="true" />}>
        <AdminPage
          products={products}
          bootstrapProducts={SHIRTS}
          bootstrapHangerProducts={HANGER_BOOTSTRAP_PRODUCTS}
          onProductsChange={saveProducts}
          onProductSave={saveProduct}
          carouselSlides={carouselSlides}
          onCarouselSlidesChange={saveCarousel}
          onProductsLoaded={(loadedProducts) => {
            const resolvedProducts = resolveBundledProductImages(loadedProducts);
            setProducts(resolvedProducts);
            const availableIds = new Set(resolvedProducts
              .filter(isStorefrontProduct)
              .map((product) => product.id));
            setWishlist((current) => current.filter((id) => availableIds.has(id)));
          }}
          onCarouselLoaded={(loadedSlides) => setCarouselSlides(resolveBundledCarouselImages(loadedSlides))}
          go={navigate}
        />
      </Suspense>
    );
  }

  return (
    <div className={`app${isAuthPage ? " account-auth" : ""}`}>
      {!isAuthPage && (
        <Header
          go={navigate}
          customer={customer}
          onLogout={signOutCustomer}
          products={storefrontProducts}
          cartCount={cart.reduce((count, item) => count + (item.quantity || 1), 0)}
          wishCount={wishlist.length}
        />
      )}
      {appError && <p className="app-account-error" role="alert">{appError}<button type="button" onClick={() => setAppError("")} aria-label="Dismiss error">×</button></p>}
      {page === "home" && (
        <main className="store-home-page">
          <HomeHero
            go={navigate}
            carouselSlides={carouselSlides}
            onImageReady={scheduleHomeContent}
          />
          {homeContentReady && (
            <Suspense fallback={null}>
              <HomePage
                go={navigate}
                addToCart={addToCart}
                toggleWishlist={toggleWishlist}
                wishlist={wishlist}
              />
            </Suspense>
          )}
        </main>
      )}
      {page === "rail" && (
        <main className="store-rail-page">
          {isRailCategory ? (
            <Suspense fallback={<div className="app-route-loading" role="status">Loading clothing rail…</div>}>
              <Rail
                key={selectedCategory}
                category={selectedCategory}
                products={storefrontProducts}
                onClose={() => navigate("/")}
                onShopAll={() => navigate(`/products?category=${encodeURIComponent(selectedCategory)}`)}
                addToCart={addToCart}
                buyNow={buyNow}
              />
            </Suspense>
          ) : (
            <section className="store-rail-not-found" role="alert">
              <h1>Choose a clothing category</h1>
              <button type="button" onClick={() => navigate("/")}>Back to home</button>
            </section>
          )}
        </main>
      )}
      <Suspense fallback={<main className="app-route-loading" aria-busy="true" />}>
      {page === "products" && (
        <ListingPage
          key={`${searchQuery}-${selectedCategory}-${selectedDiscount}-${showAllProducts}-${initialSort}`}
          go={navigate}
          catalogProducts={storefrontProducts}
          addToCart={addToCart}
          toggleWishlist={toggleWishlist}
          wishlist={wishlist}
          initialQuery={searchQuery}
          initialCategory={selectedCategory}
          initialDiscount={selectedDiscount}
          initialSort={initialSort}
        />
      )}
      {page === "product" && (
        product ? (
          <ProductPage
            key={product.id}
            item={product}
            products={storefrontProducts}
            go={navigate}
            addToCart={addToCart}
            buyNow={buyNow}
            isWishlisted={wishlist.includes(product.id)}
            toggleWishlist={() => toggleWishlist(product)}
            customer={customer}
          />
        ) : (
          <main className="store-rail-not-found" role={catalogLoaded ? "alert" : "status"}>
            <h1>{catalogLoaded ? "Product not found" : "Loading product…"}</h1>
            {catalogLoaded && <button type="button" onClick={() => navigate("/products")}>Browse products</button>}
          </main>
        )
      )}
      {page === "cart" && (
        <CartPage
          items={cart.map((item) => {
            const currentProduct = storefrontProducts.find((product) => product.id === item.id);
            return currentProduct
              ? { ...item, stock: currentProduct.stock, stockStatus: currentProduct.stockStatus }
              : item;
          })}
          go={navigate}
          updateQuantity={updateCartQuantity}
          removeItem={(lineId) =>
            setCart((items) => items.filter((item) => item.lineId !== lineId))
          }
          onCheckout={() => navigate(customer ? "/checkout" : "/account?next=/checkout")}
        />
      )}
      {page === "checkout" && (
        <CheckoutPage
          items={cart}
          customer={customer}
          go={navigate}
          onComplete={(orderNumber) => {
            setCart([]);
            navigate(`/order-success?order=${encodeURIComponent(orderNumber)}`);
          }}
        />
      )}
      {page === "order-success" && (
        <OrderSuccessPage orderNumber={completedOrderNumber} go={navigate} />
      )}
      {page === "wishlist" && (
        <WishlistPage
          items={wishlistItems}
          go={navigate}
          removeItem={toggleWishlist}
        />
      )}
      {page === "account" && (
        <AccountPage
          customer={customer}
          onLogin={signInCustomer}
          onSignup={createCustomer}
          onLogout={signOutCustomer}
          onCustomerChange={setCustomer}
          onWishlistChange={setWishlist}
          go={navigate}
        />
      )}
      </Suspense>
      <Footer go={navigate} />
    </div>
  );
}
