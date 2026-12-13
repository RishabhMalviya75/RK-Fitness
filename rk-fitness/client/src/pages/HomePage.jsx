import Navbar from '../components/common/Navbar.jsx';
import Footer from '../components/common/Footer.jsx';
import HeroSection from '../components/home/HeroSection.jsx';
import AboutSection from '../components/home/AboutSection.jsx';
import FacilitiesSection from '../components/home/FacilitiesSection.jsx';
import TrainersSection from '../components/home/TrainersSection.jsx';
import PricingPreviewSection from '../components/home/PricingPreviewSection.jsx';
import TestimonialsSection from '../components/home/TestimonialsSection.jsx';
import ContactSection from '../components/home/ContactSection.jsx';

function HomePage() {
  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      <Navbar />
      <main className="flex-1">
        <HeroSection />
        <AboutSection />
        <FacilitiesSection />
        <TrainersSection />
        <PricingPreviewSection />
        <TestimonialsSection />
        <ContactSection />
      </main>
      <Footer />
    </div>
  );
}

export default HomePage;
