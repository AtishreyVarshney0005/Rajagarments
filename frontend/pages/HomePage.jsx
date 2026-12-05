import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Headphones,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Truck,
} from "lucide-react";
import menCategory from "../assets/shop-by-feature/men.jpg";
import womenCategory from "../assets/shop-by-feature/women.jpg";
import kidsCategory from "../assets/shop-by-feature/kids.jpg";
import newbornCategory from "../assets/shop-by-feature/new-born.jpg";
import celebrationBanner from "../assets/crousel/C6.jpg";
import ProductCard from "../components/ProductCard.jsx";
import { DEFAULT_CAROUSEL_SLIDES } from "../homeCarousel.js";
import "./HomePage.css";

const categories = [
  { name: "Men", image: menCategory, note: "Modern essentials" },
  { name: "Women", image: womenCategory, note: "Made to feel special" },
  { name: "Kids", image: kidsCategory, note: "Little moments, big style" },
  { name: "New Born", image: newbornCategory, note: "Soft beginnings" },
];

const shoppingBenefits = [
  { icon: Truck, title: "Free shipping", detail: "On every order" },
  { icon: RefreshCw, title: "Easy returns", detail: "15-day returns" },
  { icon: ShieldCheck, title: "Secure payment", detail: "Shop with confidence" },
  { icon: Headphones, title: "Here to help", detail: "Personal support" },
];

export default function HomePage({
  go,
  addToCart,
  toggleWishlist,
  wishlist = [],
  products,
  carouselSlides = DEFAULT_CAROUSEL_SLIDES,
}) {
  const [activeSlide, setActiveSlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [carouselHovered, setCarouselHovered] = useState(false);
  const [carouselFocused, setCarouselFocused] = useState(false);
  const slides = carouselSlides.length ? carouselSlides : DEFAULT_CAROUSEL_SLIDES;
  const currentSlide = slides[activeSlide] || slides[0];

  useEffect(() => {
    setActiveSlide((current) => Math.min(current, slides.length - 1));
  }, [slides.length]);

  useEffect(() => {
    if (
      carouselPaused ||
      carouselHovered ||
      carouselFocused ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % slides.length);
    }, 6000);

    return () => window.clearInterval(timer);
  }, [carouselPaused, carouselHovered, carouselFocused, slides.length]);

  const showSlide = (index) => {
    setActiveSlide((index + slides.length) % slides.length);
  };

  const featuredProducts = ["Women", "Men", "Kids", "New Born"]
    .map((category) =>
      products.filter(
        (product) => product.category === category && product.image,
      ).sort((a, b) => b.popularity - a.popularity)[0],
    )
    .filter(Boolean);

  return (
    <main className="store-home-page">
      <section
        className={`store-home-hero store-home-carousel copy-${currentSlide.copySide}`}
        aria-label="Featured collections"
        aria-roledescription="carousel"
        onMouseEnter={() => setCarouselHovered(true)}
        onMouseLeave={() => setCarouselHovered(false)}
        onFocusCapture={() => setCarouselFocused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setCarouselFocused(false);
          }
        }}
      >
        <img
          key={currentSlide.image}
          className="store-home-carousel-image"
          src={currentSlide.image}
          alt={currentSlide.alt}
          style={{ "--hero-mobile-position": currentSlide.mobilePosition }}
          fetchpriority={activeSlide === 0 ? "high" : "auto"}
        />
        <div
          className="store-home-hero-copy"
          role="group"
          aria-roledescription="slide"
          aria-label={`${activeSlide + 1} of ${slides.length}`}
        >
          <p className="store-home-eyebrow">{currentSlide.eyebrow}</p>
          <h1 id="store-home-heading">
            {currentSlide.title} <em>{currentSlide.emphasis}</em>
          </h1>
          <p>{currentSlide.description}</p>
          <button
            className="store-home-cta"
            type="button"
            onClick={() => go(currentSlide.href)}
          >
            {currentSlide.cta} <ArrowRight aria-hidden="true" />
          </button>
          <div className="store-home-hero-note">
            <ShieldCheck aria-hidden="true" />
            <span>Quality you can feel. Style you can make your own.</span>
          </div>
        </div>
        <div className="store-home-carousel-controls" role="group" aria-label="Carousel controls">
          <button
            className="store-home-carousel-control"
            type="button"
            aria-label="Previous featured collection"
            onClick={() => showSlide(activeSlide - 1)}
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <div className="store-home-carousel-dots" role="group" aria-label="Choose a slide">
            {slides.map((slide, index) => (
              <button
                className={`store-home-carousel-dot${index === activeSlide ? " active" : ""}`}
                key={slide.badge}
                type="button"
                aria-label={`Show slide ${index + 1}: ${slide.badge}`}
                aria-current={index === activeSlide ? "true" : undefined}
                onClick={() => showSlide(index)}
              />
            ))}
          </div>
          <button
            className="store-home-carousel-control"
            type="button"
            aria-label="Next featured collection"
            onClick={() => showSlide(activeSlide + 1)}
          >
            <ArrowRight aria-hidden="true" />
          </button>
          <button
            className="store-home-carousel-control store-home-carousel-toggle"
            type="button"
            aria-label={carouselPaused ? "Play featured carousel" : "Pause featured carousel"}
            aria-pressed={carouselPaused}
            onClick={() => {
              setCarouselPaused((paused) => !paused);
              setCarouselFocused(false);
            }}
          >
            {carouselPaused
              ? <Play aria-hidden="true" />
              : <Pause aria-hidden="true" />}
          </button>
        </div>
      </section>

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
              <img src={category.image} alt="" loading="lazy" />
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
          src={celebrationBanner}
          alt="Two women celebrating together in occasionwear"
          loading="lazy"
        />
      </section>
    </main>
  );
}
