import { channels, features } from "@/lib/site";

const colorOf = (id: string) => channels.find((c) => c.id === id)?.color ?? "#fff";

export function Features() {
  return (
    <section id="features" className="band section">
      <div className="section-head reveal">
        <h2>One agent across every channel your customers use</h2>
        <p>
          Calls, SMS, WhatsApp and web chat all flow into the same AI, so it
          remembers context and gives the same answer everywhere.
        </p>
      </div>

      <div className="feature-grid">
        {features.map((f, i) => (
          <article
            key={f.title}
            className="card reveal"
            style={{ transitionDelay: `${i * 60}ms` }}
          >
            <span className="card-dot" style={{ background: colorOf(f.channel) }} />
            <h3>{f.title}</h3>
            <p>{f.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
