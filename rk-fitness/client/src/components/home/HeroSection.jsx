import Button from '../common/Button.jsx';
import SafeImage from '../common/SafeImage.jsx';
import { MEDIA_ASSETS } from '../../data/mockContent.js';

function HeroSection() {
  return (
    <section
      id="home"
      className="relative min-h-[640px] lg:min-h-[760px] flex items-center overflow-hidden border-b border-outline"
    >
      <SafeImage
        src={MEDIA_ASSETS.heroBg}
        alt="Athlete preparing for barbell lift inside RK FITNESS performance floor"
        className="absolute inset-0 w-full h-full object-cover"
        fallbackLabel="RK FITNESS FLOOR"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-surface via-surface/85 to-surface/35" />

      <div className="relative z-10 max-w-7xl mx-auto w-full px-gutter-md md:px-page-margin py-section">
        <div className="max-w-2xl flex flex-col gap-gutter-lg">
          <div className="inline-flex items-center gap-gutter-sm bg-surface-container border border-outline px-3 py-1.5 rounded-full w-fit">
            <span className="w-2 h-2 rounded-full bg-primary" />
            <span className="text-label-sm uppercase tracking-widest text-on-surface">
              Train Hard. Stay Strong.
            </span>
          </div>

          <h1 className="font-headline text-display-xl-mobile md:text-display-xl text-on-surface uppercase text-balance">
            BUILD YOUR <span className="text-primary">STRONGEST</span> SELF.
          </h1>

          <p className="text-body-lg text-on-surface-variant max-w-prose text-pretty">
            Transform your body, strengthen your mind, and become the best version of yourself.
          </p>

          <div className="flex flex-wrap items-center gap-gutter-md pt-gutter-xs">
            <Button to="/register" variant="primary">
              <span>Join Now</span>
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                arrow_forward
              </span>
            </Button>
            <Button to="/plans" variant="secondary">
              <span>Explore Memberships</span>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

export default HeroSection;
