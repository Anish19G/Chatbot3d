/**
 * /setup: the picture guide a business follows to connect to Aura.
 * Drawn screenshots with numbered arrows (lib/setupShots.ts) beside matching
 * notes. Static page, no 3D scene, so it loads fast and prints well.
 */
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { brand } from "@/lib/site";
import { platform } from "@/lib/platform";
import { SAMPLE, shots } from "@/lib/setupShots";
import { CopyCode } from "@/components/CopyCode";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SceneLoader } from "@/components/scene/SceneLoader";
import { ScrollTracker } from "@/components/ScrollTracker";
import "./setup.css";

export const metadata: Metadata = {
  title: `Setup guide · ${brand.name}`,
  description: "Step-by-step pictures: connect your business phone and website to Aura in about 20 minutes.",
};

const STEPS = [
  { id: "login", label: "Log in" },
  { id: "info", label: "Add your info" },
  { id: "voice", label: "Voice & test" },
  { id: "forward", label: "Forward calls" },
  { id: "chat", label: "Website chat" },
  { id: "check", label: "Check it works" },
];

export default function SetupGuide() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      <SceneLoader />
      <ScrollTracker />
      <header className="nav is-scrolled">
        <a href="/" className="logo" aria-label={`${brand.name} home`}>
          <span className="logo-mark" aria-hidden="true" />
          {brand.name}
        </a>
        <nav className="setup-nav">
          <a href="/">Home</a>
          <ThemeToggle />
          <a href={`${platform.dashboardUrl}/login`} className="btn btn-small">Log in</a>
        </nav>
      </header>

      <main className="setup">
        <section className="setup-hero">
          <h1>Connect your business to {brand.name}, step by step</h1>
          <p className="lead">
            About 20 minutes, with a picture for every step. You keep your own phone number. Follow the coral numbers on each picture.
          </p>
          <nav className="setup-toc" aria-label="Steps">
            {STEPS.map((s, i) => (
              <a key={s.id} href={`#${s.id}`}><b>{i < 5 ? i + 1 : "✓"}</b>{s.label}</a>
            ))}
          </nav>
          <div className="setup-before">
            <b>Before you start:</b> we send you your dashboard login and your own Aura phone number. Everything below happens in the dashboard
            or on your own phone. When you log in, the <b>Get started</b> page shows the same steps with your own number filled in.
          </div>
        </section>

        <Step id="login" n="1" title="Log in to your dashboard" time="1 minute" shot={shots.login}
          intro="Open the dashboard link we sent you, in any browser.">
          <li>Type your login email.</li>
          <li>Type your password.</li>
          <li>Click <b>Log in</b>. You land on <b>Get started</b>, your setup checklist.</li>
        </Step>

        <Step id="checklist" n="" title="Your checklist" time="Shows what's left" shot={shots.start}
          intro="Get started ticks each step off by itself, so you always know what's next.">
          <li><b>Get started</b> is the first item in the left menu.</li>
          <li>The bar shows how many steps are done.</li>
          <li>The highlighted card is your next step. Click it for instructions.</li>
        </Step>

        <Step id="info" n="2" title="Add your business information" time="5 to 10 minutes" shot={shots.knowledge}
          intro="Your assistant answers only from what you write here, so add what customers ask about most.">
          <li>Click <b>Knowledge</b>.</li>
          <li>Click <b>+ Add document</b>.</li>
          <li>Give it a short <b>Title</b>, like “Opening hours”.</li>
          <li>Write the facts in <b>Content</b>. Leave a blank line between topics.</li>
          <li>Click <b>Save and index</b>. Repeat for prices, services, location and parking.</li>
        </Step>

        <Step id="voice" n="3" title="Choose the voice and greeting" time="3 minutes" shot={shots.agent}>
          <li>Click <b>AI agent</b>.</li>
          <li><b>Agent name</b> is what your assistant calls itself.</li>
          <li>Pick a <b>voice</b> for phone calls.</li>
          <li>The <b>Greeting</b> is the first thing callers hear.</li>
          <li><b>Transfer calls to</b>: your staff number, for callers who ask for a person.</li>
          <li>Click <b>Save changes</b>.</li>
        </Step>

        <Step id="test" n="" title="Then try it yourself" time="2 minutes" shot={shots.test}>
          <li>Click <b>Test your AI</b>.</li>
          <li>Type a question a customer would ask and press <b>Send</b>.</li>
          <li>Check the answer. If it's wrong, fix it in Knowledge.</li>
        </Step>

        <Step id="forward" n="4" title="Forward missed calls to your Aura number" time="2 minutes" shot={shots.dial} phone
          intro="This is done on your business phone, not in Aura. Your phone still rings first; only calls you miss go to your assistant."
          extra={
            <>
              <div className="setup-codes">
                <CopyCode label="No answer within 20 seconds" value={`**61*${SAMPLE.auraNumber}*20#`} />
                <CopyCode label="Busy on another call" value={`**67*${SAMPLE.auraNumber}#`} />
                <CopyCode label="Phone off or no signal" value={`**62*${SAMPLE.auraNumber}#`} />
              </div>
              <p className="setup-note">
                Do all three, using <b>your own Aura number</b> in place of the example {SAMPLE.auraLocal}. Your Get started page shows the
                codes with your number already in them. To pause Aura, dial <code>##002#</code>.
              </p>
            </>
          }>
          <li>Open your phone's keypad and type the first code.</li>
          <li>Press the green <b>call</b> button.</li>
          <li>Your phone confirms forwarding is on. Press <b>OK</b>.</li>
        </Step>
        <div className="setup-wide setup-note">
          <b>Android:</b> you can also use Phone → Settings → Calls → Call forwarding, and set When unanswered, When busy and When unreachable.{" "}
          <b>iPhone:</b> use the codes; the iPhone setting forwards every call. <b>Landline or office phone system:</b> ask your phone company or
          IT person to “divert calls on no answer, busy and unreachable” to your Aura number.
        </div>

        <Step id="chat" n="5" title="Add the chat bubble to your website" time="5 minutes, or send this to your web person" shot={shots.code}
          extra={
            <>
              <CopyCode label="Example (your own line is on your Get started page)" value={SAMPLE.snippet} />
              <ul className="setup-plat">
                <li><b>WordPress</b> “WPCode” plugin → Header &amp; Footer → paste in Footer</li>
                <li><b>Wix</b> Settings → Custom code → Body end, all pages</li>
                <li><b>Shopify</b> Themes → Edit code → theme.liquid → above &lt;/body&gt;</li>
                <li><b>Squarespace</b> Settings → Advanced → Code injection → Footer</li>
              </ul>
            </>
          }>
          <li>Paste your Aura line just above <code>&lt;/body&gt;</code>.</li>
          <li>Click <b>Save</b> or <b>Publish</b>. A chat bubble appears in the corner of your site.</li>
        </Step>

        <Step id="check" n="✓" title="Check it works" time="5 minutes" shot={shots.inbox}
          intro="From a different phone, call your business number and don't answer. After about 20 seconds your assistant answers. Ask for a booking, hang up, then open Inbox.">
          <li>The call appears at the top of <b>Inbox</b> with the caller's number.</li>
          <li>Read the <b>summary</b>. The booking also appears in <b>Tasks</b>.</li>
          <li>Type here to <b>take over</b> and reply to the customer yourself.</li>
        </Step>

        <section className="setup-wide setup-faq">
          <h2>If something isn't right</h2>
          <details><summary>My voicemail answers instead of Aura</summary><p>Voicemail takes missed calls first. Turn it off, or ask your phone company to replace it with forwarding to your Aura number.</p></details>
          <details><summary>The phone says forwarding failed</summary><p>Some plans don't allow forwarding or use other codes. Call your phone company and ask them to set it up.</p></details>
          <details><summary>Calls show my number, not the customer's</summary><p>Ask your phone company to keep the original caller's number on forwarded calls.</p></details>
          <details><summary>Aura gave a wrong answer</summary><p>Correct it on the Knowledge page. New calls use the updated answer straight away.</p></details>
          <details><summary>Does forwarding cost me anything?</summary><p>Depending on your plan, your phone company may charge a normal call rate per forwarded call. Aura's own call costs are in your Aura plan.</p></details>
          <p className="setup-small">Pictures are drawings of the screens; phone menus differ slightly by brand. Bright Dental and all numbers shown are examples.</p>
        </section>
      </main>
    </>
  );
}

function Step({ id, n, title, time, intro, shot, phone, extra, children }: {
  id: string; n: string; title: string; time: string; intro?: string; shot: string; phone?: boolean; extra?: ReactNode; children: ReactNode;
}) {
  return (
    <section id={id} className={`setup-step${n ? "" : " is-sub"}`}>
      <div className="setup-head">
        {n && <span className="setup-num">{n}</span>}
        <div>
          <h2>{title}</h2>
          <span className="setup-time">{time}</span>
        </div>
      </div>
      {intro && <p className="setup-intro">{intro}</p>}
      <div className="setup-shot">
        <div className={`setup-frame reveal${phone ? " is-phone" : ""}`} dangerouslySetInnerHTML={{ __html: shot }} />
        <div>
          <ol className="setup-notes">{children}</ol>
          {extra}
        </div>
      </div>
    </section>
  );
}
