import {
  ArrowRight,
  CreditCard,
  Headphones,
  PackageCheck,
  RefreshCw,
  Search,
  ShoppingBag,
  ShieldCheck,
  Truck,
} from "lucide-react";
import ProductCard from "../components/ProductCard.jsx";
import { matchesDiscountTier } from "../data.js";
import "./HomePage.css";

const categories = [
  { name: "Men", image: "/images/categories/men-640.webp", srcSet: "/images/categories/men-640.webp 640w, /images/categories/men-1024.webp 1024w", note: "Modern essentials" },
  { name: "Women", image: "/images/categories/women-640.webp", srcSet: "/images/categories/women-640.webp 640w, /images/categories/women-1024.webp 1024w", note: "Made to feel special" },
  { name: "Kids", image: "/images/categories/kids-640.webp", srcSet: "/images/categories/kids-640.webp 640w, /images/categories/kids-1024.webp 1024w", note: "Little moments, big style" },
  { name: "New Born", image: "/images/categories/new-born-640.webp", srcSet: "/images/categories/new-born-640.webp 640w, /images/categories/new-born-1024.webp 1024w", note: "Soft beginnings" },
];
const discountTiers = [30, 40, 50, 60];

const shoppingBenefits = [
  { icon: Truck, title: "Free shipping", detail: "On every order" },
  { icon: RefreshCw, title: "Easy returns", detail: "15-day returns" },
  { icon: ShieldCheck, title: "Secure payment", detail: "Shop with confidence" },
  { icon: Headphones, title: "Here to help", detail: "Personal support" },
];

const orderSteps = [
  {
    icon: Search,
    title: "Browse the collection",
    detail: "Explore our categories and find a style that feels like you.",
  },
  {
    icon: ShoppingBag,
    title: "Choose your fit",
    detail: "Select your size and colour, then add your favourite to the bag.",
  },
  {
    icon: CreditCard,
    title: "Checkout with ease",
    detail: "Add your delivery details and choose an available payment option.",
  },
  {
    icon: PackageCheck,
    title: "Get it delivered",
    detail: "Place your order and look forward to your new favourite.",
  },
];

export default function HomePage({
  go,
  addToCart,
  toggleWishlist,
  wishlist = [],
  products,
}) {
  const featuredProducts = ["Women", "Men", "Kids", "New Born"]
    .map((category) =>
      products.filter(
        (product) => product.category === category && product.image,
      ).sort((a, b) => b.popularity - a.popularity)[0],
    )
    .filter(Boolean);
  const discountOffers = discountTiers;

  return (
    <>
      <section className="store-home-perks" aria-label="Shopping benefits">
        {shoppingBenefits.map(({ icon: Icon, title, detail }) => (
          <div className="store-home-perk" key={title}>
            <Icon aria-hidden="true" />
            <span>
              <strong>{title}</strong>
              <small>{detail}</small>
            </span>
          </div>
        ))}
      </section>

      <section className="store-home-discounts" aria-labelledby="store-discounts-heading">
        <div className="store-home-section-heading">
          <div>
            <p className="store-section-eyebrow">MORE STYLE, BETTER VALUE</p>
            <h2 id="store-discounts-heading">Shop by discount</h2>
          </div>
          <p>Find your next favourite at a price you’ll love.</p>
        </div>
        <div className="store-discount-grid">
          {discountOffers.map((offer) => {
            const count = products.filter((product) => matchesDiscountTier(product, offer)).length;
            return (
              <button
                className="store-discount-card"
                key={offer}
                type="button"
                aria-label={`Shop ${offer}% off styles, ${count} available`}
                onClick={() => go(`/products?off=${offer}`)}
              >
                <span className="store-discount-circle">
                  <strong>{offer}%</strong>
                  <small>OFF</small>
                </span>
                <span className="store-discount-caption">
                  {count} {count === 1 ? "style" : "styles"}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="store-home-section" aria-labelledby="store-categories-heading">
        <div className="store-home-section-heading">
          <div>
            <p className="store-section-eyebrow">A STYLE FOR EVERY STORY</p>
            <h2 id="store-categories-heading">Shop by category</h2>
          </div>
          <button type="button" onClick={() => go("/products?all=1")}>
            Explore all <ArrowRight aria-hidden="true" />
          </button>
        </div>
        <div className="store-category-grid">
          {categories.map((category) => (
            <button
              className="store-category-card"
              key={category.name}
              type="button"
              onClick={() =>
                go(`/products?category=${encodeURIComponent(category.name)}`)
              }
              aria-label={`Shop ${category.name}`}
            >
              <img
                src={category.image}
                srcSet={category.srcSet}
                sizes="(max-width: 720px) 50vw, 25vw"
                alt=""
                loading="lazy"
                decoding="async"
              />
              <span className="store-category-card-copy">
                <span>
                  <small>{category.note}</small>
                  <strong>{category.name}</strong>
                </span>
                <ArrowRight aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="store-home-products" aria-labelledby="store-favourites-heading">
        <div className="store-home-section">
          <div className="store-home-section-heading">
            <div>
              <p className="store-section-eyebrow">LOVED FOR A REASON</p>
              <h2 id="store-favourites-heading">A few favourites</h2>
            </div>
            <button type="button" onClick={() => go("/products?all=1")}>
              View all styles <ArrowRight aria-hidden="true" />
            </button>
          </div>
          <div className="store-home-product-grid">
            {featuredProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                go={go}
                addToCart={addToCart}
                toggleWishlist={() => toggleWishlist(product.id)}
                isWishlisted={wishlist.includes(product.id)}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="store-home-how-to-order" aria-labelledby="store-order-heading">
        <div className="store-home-order-heading">
          <h2 id="store-order-heading">How to order</h2>
          <p>From finding your favourite to delivery at your door.</p>
        </div>
        <div className="store-home-order-grid">
          {orderSteps.map(({ icon: Icon, title, detail }, index) => (
            <article className="store-home-order-step" key={title}>
              <span className="store-home-order-number">{String(index + 1).padStart(2, "0")}</span>
              <span className="store-home-order-icon"><Icon aria-hidden="true" /></span>
              <h3>{title}</h3>
              <p>{detail}</p>
            </article>
          ))}
        </div>
        <button className="store-home-order-cta" type="button" onClick={() => go("/products?all=1")}>
          Start shopping <ArrowRight aria-hidden="true" />
        </button>
      </section>

      <section className="store-home-story" aria-labelledby="store-story-heading">
        <div className="store-home-story-copy">
          <p className="store-section-eyebrow">DRESSED FOR THE MOMENT</p>
          <h2 id="store-story-heading">Make room for a little celebration.</h2>
          <p>
            From easy everyday favourites to occasion-ready looks, find pieces
            that make getting dressed feel like the best part of the day.
          </p>
          <button type="button" onClick={() => go("/products?all=1")}>
            Explore the collection <ArrowRight aria-hidden="true" />
          </button>
        </div>
        <img
          src="/images/hero/celebration-1600.webp"
          srcSet="/images/hero/celebration-640.webp 640w, /images/hero/celebration-1024.webp 1024w, /images/hero/celebration-1600.webp 1600w"
          sizes="(max-width: 720px) 100vw, 50vw"
          alt="Two women celebrating together in occasionwear"
          loading="lazy"
          decoding="async"
        />
      </section>
    </>
  );
}
