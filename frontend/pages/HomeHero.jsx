import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Pause,
  Play,
  ShieldCheck,
} from "lucide-react";
import { DEFAULT_CAROUSEL_SLIDES } from "../homeCarousel.js";
import "./HomePage.css";

const marqueeItems = [
  "DROP 01",
  "300 PIECES PER COLOUR",
  "NO RESTOCKS",
  "8.5 OZ COTTON",
  "SHIPS WORLDWIDE",
];

export default function HomeHero({
  go,
  carouselSlides = DEFAULT_CAROUSEL_SLIDES,
  onImageReady,
}) {
  const [activeSlide, setActiveSlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [carouselHovered, setCarouselHovered] = useState(false);
  const [carouselFocused, setCarouselFocused] = useState(false);
  const initialAutoAdvance = useRef(true);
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

    let interval;
    const timer = window.setTimeout(() => {
      initialAutoAdvance.current = false;
      setActiveSlide((current) => (current + 1) % slides.length);
      interval = window.setInterval(() => {
        setActiveSlide((current) => (current + 1) % slides.length);
      }, 6000);
    }, initialAutoAdvance.current ? 15000 : 6000);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [carouselPaused, carouselHovered, carouselFocused, slides.length]);

  const showSlide = (index) => {
    setActiveSlide((index + slides.length) % slides.length);
  };

  return (
    <>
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
        srcSet={currentSlide.srcSet}
        sizes="100vw"
        alt={currentSlide.alt}
        style={{ "--hero-mobile-position": currentSlide.mobilePosition }}
        loading="eager"
        decoding="async"
        fetchpriority="high"
        onLoad={onImageReady}
        onError={onImageReady}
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
    <div className="marquee marquee--hero" aria-hidden="true">
      <div className="marquee__track">
        {Array.from({ length: 4 }, (_, repetition) => (
          <span className="marquee__set" key={repetition}>
            {marqueeItems.map((item) => (
              <span className="marquee__item" key={item}>
                {item}<i>•</i>
              </span>
            ))}
          </span>
        ))}
      </div>
    </div>
    </>
  );
}
