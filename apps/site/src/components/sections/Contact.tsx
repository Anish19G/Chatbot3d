"use client";

/**
 * Contact — a "book a demo" form.
 * It validates in the browser and shows a confirmation, but does not send
 * anything yet. Hook `onSubmit` up to an API route or form service later.
 */
import { useState, type FormEvent } from "react";
import { brand } from "@/lib/site";

export function Contact() {
  const [sentTo, setSentTo] = useState<string | null>(null);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setSentTo(String(data.get("name") || "there"));
    e.currentTarget.reset();
  }

  return (
    <section id="contact" className="band section contact">
      <div className="contact-inner reveal">
        <div className="section-head">
          <h2>See {brand.name} on your own phone line</h2>
          <p>
            Tell us a little about your business and we&apos;ll set up a
            private demo trained on your own FAQs.
          </p>
        </div>

        {sentTo ? (
          <div className="form-done" role="status">
            <h3>Thanks, {sentTo}.</h3>
            <p>
              Your details were captured on this page only. This form isn&apos;t
              connected to a backend yet, so nothing has been sent.
            </p>
            <button className="btn btn-ghost" onClick={() => setSentTo(null)}>
              Fill it in again
            </button>
          </div>
        ) : (
          <form className="form" onSubmit={onSubmit}>
            <div className="field">
              <label htmlFor="name">Your name</label>
              <input id="name" name="name" required autoComplete="name" />
            </div>
            <div className="field">
              <label htmlFor="email">Work email</label>
              <input id="email" name="email" type="email" required autoComplete="email" />
            </div>
            <div className="field">
              <label htmlFor="company">Business name</label>
              <input id="company" name="company" autoComplete="organization" />
            </div>
            <div className="field">
              <label htmlFor="volume">Calls and messages per week</label>
              <select id="volume" name="volume" defaultValue="">
                <option value="" disabled>Choose a range</option>
                <option>Under 100</option>
                <option>100 to 500</option>
                <option>500 to 2,000</option>
                <option>Over 2,000</option>
              </select>
            </div>
            <div className="field field-wide">
              <label htmlFor="message">What should the agent handle first?</label>
              <textarea id="message" name="message" rows={4} />
            </div>
            <button type="submit" className="btn field-wide">Request my demo</button>
          </form>
        )}
      </div>
    </section>
  );
}
