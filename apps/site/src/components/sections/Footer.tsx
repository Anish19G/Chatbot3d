import { brand, nav } from "@/lib/site";

export function Footer() {
  return (
    <footer className="footer band">
      <div className="footer-inner">
        <a href="#top" className="logo">
          <span className="logo-mark" aria-hidden="true" />
          {brand.name}
        </a>
        <nav className="footer-links" aria-label="Footer">
          {nav.map((n) => (
            <a key={n.href} href={n.href}>{n.label}</a>
          ))}
          <a href="/setup">Setup guide</a>
        </nav>
        <p className="footer-small">
          © {new Date().getFullYear()} {brand.name}. Built by Anish Gurung.
        </p>
      </div>
    </footer>
  );
}
