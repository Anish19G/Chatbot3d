import { steps } from "@/lib/site";

export function HowItWorks() {
  return (
    <section id="how" className="band section how">
      <div className="how-inner">
        <div className="section-head reveal">
          <h2>Live in an afternoon, not a quarter</h2>
          <p>No new phone system and nothing to install. Four steps:</p>
        </div>

        <ol className="steps">
          {steps.map((s, i) => (
            <li key={s.title} className="step reveal" style={{ transitionDelay: `${i * 80}ms` }}>
              <span className="step-line" aria-hidden="true" />
              <div>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <a href="/setup" className="how-link reveal">See the full setup guide, with pictures →</a>
      </div>
    </section>
  );
}
