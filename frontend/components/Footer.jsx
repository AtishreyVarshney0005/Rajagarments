import "./Footer.css";

const shopLinks = [
  { label: "All styles", path: "/products?all=1" },
  { label: "For men", path: "/products?category=Men" },
  { label: "For women", path: "/products?category=Women" },
  { label: "For kids", path: "/products?category=Kids" },
  { label: "For little ones", path: "/products?category=New%20Born" },
];

const socialLinks = [
  {
    name: "Instagram",
    href: "https://www.instagram.com/explore/search/keyword/?q=Raja%20Garments",
    icon: <><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle className="social-icon-dot" cx="17.7" cy="6.5" r=".7" /></>,
  },
  {
    name: "Facebook",
    href: "https://www.facebook.com/search/top/?q=Raja%20Garments",
    icon: <path d="M14.2 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.6 1.6-1.6h1.7V3.8c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3V10H8v3h2.8v8z" />,
  },
  {
    name: "YouTube",
    href: "https://www.youtube.com/results?search_query=Raja+Garments",
    icon: <><path d="M21 7.2a2.6 2.6 0 0 0-1.8-1.8C17.6 5 12 5 12 5s-5.6 0-7.2.4A2.6 2.6 0 0 0 3 7.2 27 27 0 0 0 2.6 12 27 27 0 0 0 3 16.8a2.6 2.6 0 0 0 1.8 1.8C6.4 19 12 19 12 19s5.6 0 7.2-.4a2.6 2.6 0 0 0 1.8-1.8 27 27 0 0 0 .4-4.8 27 27 0 0 0-.4-4.8Z" /><path d="m10 15 5-3-5-3z" /></>,
  },
];

export default function Footer({ go }) {
  return (
    <footer className="store-footer">
      <section className="store-footer-promo" aria-label="Explore the Raja Garments collection">
        <img
          src="/images/categories/women-640.webp"
          srcSet="/images/categories/women-640.webp 640w, /images/categories/women-1024.webp 1024w"
          sizes="(max-width: 650px) 76vw, 56vw"
          alt=""
          loading="lazy"
          decoding="async"
        />
        <div className="store-footer-promo-copy">
          <p>THE RAJA COLLECTION <span>·</span> STYLE FOR EVERY GENERATION</p>
          <h2>Make room for something wonderful.</h2>
          <span>Thoughtful finds, made to feel like you.</span>
          <button type="button" onClick={() => go("/products?all=1")}>
            Explore Collection <span aria-hidden="true">→</span>
          </button>
        </div>
        <span className="store-footer-promo-seal" aria-hidden="true">✳</span>
      </section>

      <div className="store-footer-main">
        <section className="store-footer-brand">
          <button type="button" className="store-footer-brand-home" onClick={() => go("/")}>
            <img src="/logo.webp" alt="" />
            <span>RAJA GARMENTS</span>
          </button>
          <p>Tradition, thoughtfully dressed.<br />Style for every generation.</p>
          <div className="store-footer-socials" aria-label="Social media">
            {socialLinks.map((social) => (
              <a
                key={social.name}
                href={social.href}
                target="_blank"
                rel="noreferrer"
                aria-label={`Search Raja Garments on ${social.name}`}
                title={social.name}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">{social.icon}</svg>
              </a>
            ))}
          </div>
        </section>

        <nav className="store-footer-links" aria-label="Shop">
          <h3>Shop</h3>
          {shopLinks.map((link) => (
            <button key={link.label} onClick={() => go(link.path)}>
              {link.label}
            </button>
          ))}
        </nav>

        <nav className="store-footer-links" aria-label="Explore">
          <h3>Explore</h3>
          <button onClick={() => go("/wishlist")}>Your wishlist</button>
          <button onClick={() => go("/cart")}>Shopping bag</button>
          <a href="/#store-categories-heading">Shop by category</a>
        </nav>

        <section className="store-footer-about">
          <h3>About us</h3>
          <p>Bringing together considered styles for every generation.</p>
          <a href="/#store-story-heading">Our story <span aria-hidden="true">→</span></a>
        </section>

        <section className="store-footer-contact">
          <h3>Contact</h3>
          <p>Questions about a style or order? We’d love to help.</p>
          <div className="store-footer-contact-socials">
            {socialLinks.slice(0, 2).map((social) => (
              <a key={social.name} href={social.href} target="_blank" rel="noreferrer">
                {social.name}
              </a>
            ))}
          </div>
        </section>

        <section className="store-footer-contact store-footer-location">
          <h3>Store location</h3>
          <address>Raja Garments<br />Sira, Karnataka, India</address>
          <a
            href="https://www.google.com/maps/search/?api=1&query=Raja+Garments+Sira+Karnataka"
            target="_blank"
            rel="noreferrer"
          >
            Get directions <span aria-hidden="true">↗</span>
          </a>
        </section>
      </div>

      <div className="store-footer-bottom">
        <span>© {new Date().getFullYear()} Raja Garments. All rights reserved.</span>
        <span>Made with care in Sira, Karnataka.</span>
      </div>
    </footer>
  );
}
