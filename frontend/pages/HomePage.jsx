import {
  ArrowRight,
  CreditCard,
  PackageCheck,
  Search,
  ShoppingBag,
} from "lucide-react";
import HomeFaq from "./HomeFaq.jsx";
import NextDrop from "./NextDrop.jsx";
import WeightTest from "./WeightTest.jsx";
import WashTest from "./WashTest.jsx";
import "./HomePage.css";

const categories = [
  { name: "Men", image: "/Shop%20by%20category/men.webp", note: "Modern essentials" },
  { name: "Women", image: "/Shop%20by%20category/women.webp", note: "Made to feel special" },
  { name: "Kids", image: "/Shop%20by%20category/kids.webp", note: "Little moments, big style" },
  { name: "New Born", image: "/Shop%20by%20category/new-born.webp", note: "Soft beginnings" },
];

function CategoryImage({ category }) {
  return (
    <img
      src={category.image}
      alt=""
      loading="lazy"
      decoding="async"
    />
  );
}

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
}) {
  return (
    <>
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
              aria-label={`Open ${category.name} clothing rail`}
              onClick={() => go(`/rail?category=${encodeURIComponent(category.name)}`)}
            >
              <CategoryImage category={category} />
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

      <WeightTest />

      <WashTest />

      <HomeFaq />

      <NextDrop />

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

      <section className="store-home-video" aria-label="Raja Garments video">
        <video autoPlay loop muted playsInline preload="metadata">
          <source src="/video.webm" type="video/webm" />
          Your browser does not support embedded videos.
        </video>
      </section>

    </>
  );
}
