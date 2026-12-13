import SafeImage from '../common/SafeImage.jsx';
import { MEDIA_ASSETS } from '../../data/mockContent.js';

const CLUB_STATS = [
  { value: '18,000', label: 'Sq Ft Facility', accent: true },
  { value: '15+', label: 'Master Coaches', accent: false },
  { value: '05–23', label: 'Daily Hours', accent: false },
];

function AboutSection() {
  return (
    <section id="about" className="py-section border-b border-outline">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
        <div className="lg:col-span-6">
          <div className="rounded-lg overflow-hidden border border-outline bg-surface-container">
            <SafeImage
              src={MEDIA_ASSETS.aboutFloor}
              alt="RK FITNESS main training floor with calibrated plates and power racks"
              className="w-full h-80 md:h-[420px] object-cover"
              fallbackLabel="TRAINING FLOOR"
            />
          </div>
        </div>

        <div className="lg:col-span-6 flex flex-col gap-gutter-lg">
          <span className="text-label-sm uppercase tracking-widest text-primary">
            About RK FITNESS
          </span>
          <h2 className="font-headline text-display-lg-mobile md:text-display-lg text-on-surface uppercase text-balance">
            Engineered For Discipline &amp; Measurable Progress.
          </h2>
          <p className="text-body-lg text-on-surface-variant text-pretty">
            RK FITNESS was built for people who take training seriously. From competition-grade
            powerlifting platforms to structured metabolic conditioning zones, every square foot is
            designed to eliminate friction and elevate your daily output.
          </p>
          <p className="text-body-md text-on-surface-variant text-pretty">
            Whether you are stepping under a barbell for the first time or preparing for your next
            personal record, our coaches and community hold the standard high.
          </p>

          <div className="grid grid-cols-3 gap-gutter-md pt-gutter-md border-t border-outline">
            {CLUB_STATS.map((stat) => (
              <div key={stat.label}>
                <p
                  className={`font-mono text-mono-lg tabular-nums ${
                    stat.accent ? 'text-primary' : 'text-on-surface'
                  }`}
                >
                  {stat.value}
                </p>
                <p className="text-label-sm text-on-surface-variant uppercase">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default AboutSection;
