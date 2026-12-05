/**
 * Home page. The 3D canvas sits fixed behind everything (SceneLoader);
 * the sections scroll over it, and ScrollTracker tells the scene how far
 * down the page the visitor is. ChatWidget is the floating AI chat button.
 */
import { SceneLoader } from "@/components/scene/SceneLoader";
import { ScrollTracker } from "@/components/ScrollTracker";
import { Navbar } from "@/components/sections/Navbar";
import { Hero } from "@/components/sections/Hero";
import { Features } from "@/components/sections/Features";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { DemoChat } from "@/components/sections/DemoChat";
import { Contact } from "@/components/sections/Contact";
import { Footer } from "@/components/sections/Footer";
import { ChatWidget } from "@/components/chat/ChatWidget";

export default function Home() {
  return (
    <>
      <SceneLoader />
      <ScrollTracker />
      <Navbar />
      <main className="content">
        <Hero />
        <Features />
        <HowItWorks />
        <DemoChat />
        <Contact />
      </main>
      <Footer />
      <ChatWidget />
    </>
  );
}
