import Nav from "../components/Nav";
import Hero from "../components/Hero";
import HeroMesh from "../components/HeroMesh";
import About from "../components/About";
import Work from "../components/Work";
import Experience from "../components/Experience";
import Skills from "../components/Skills";
import Contact from "../components/Contact";
import Footer from "../components/Footer";
import { useReveal } from "../reveal";

export default function Home() {
  useReveal();
  return (
    <div className="page-wide">
      <a className="skip" href="#work">
        Skip to work
      </a>
      <Nav />
      <main id="main">
        <div className="hero-bg">
          <HeroMesh />
          <Hero />
        </div>
        <About />
        <Work />
        <Experience />
        <Skills />
        <Contact />
      </main>
      <Footer />
    </div>
  );
}
