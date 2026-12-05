import { brand, heroPoints } from "@/lib/site";
import { platform } from "@/lib/platform";

export function Hero() {
  return (
    <section id="top" className="hero band">
      <div className="hero-copy">
        <p className="kicker">{brand.tagline}</p>
        <h1>
          Every call answered.
          <br />
          Every message handled.
        </h1>
        <p className="lead">
          {brand.name} is an AI agent that picks up your phone, replies to your
          texts, WhatsApp and website chats, and books, confirms and follows up, in your
          brand&apos;s voice, at any hour.
        </p>
        <div className="hero-actions">
          <a href="#demo" className="btn">Try the live demo</a>
          <a href={`${platform.dashboardUrl}/login?signup=1`} className="btn btn-ghost">Start free</a>
        </div>
      </div>

      <dl className="hero-points">
        {heroPoints.map((p) => (
          <div key={p.label}>
            <dt>{p.label}</dt>
            <dd>{p.value}</dd>
          </div>
        ))}
      </dl>

      {/* <a href="#features" className="scroll-hint">Scroll to explore</a> */}
    </section>
  );
}
