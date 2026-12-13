import { GYM_FACILITIES } from '../../data/mockContent.js';

function FacilitiesSection() {
  return (
    <section id="facilities" className="py-section bg-surface-container-low border-b border-outline">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin flex flex-col gap-gutter-xl">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <span className="text-label-sm uppercase tracking-widest text-primary">
              Training Zones
            </span>
            <h2 className="font-headline text-display-lg-mobile md:text-display-lg text-on-surface uppercase">
              World-Class Facilities
            </h2>
          </div>
          <p className="text-body-md text-on-surface-variant max-w-md">
            Six dedicated performance zones equipped for strength, hypertrophy, endurance, and
            guided coaching.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch">
          {GYM_FACILITIES.map((facility) => (
            <article
              key={facility.title}
              className="bg-surface-container border border-outline hover:border-primary rounded-lg p-gutter-lg flex flex-col gap-gutter-md transition-colors duration-state-change"
            >
              <div className="w-12 h-12 rounded bg-primary-container text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                  {facility.icon}
                </span>
              </div>
              <h3 className="font-headline text-headline-md text-on-surface uppercase">
                {facility.title}
              </h3>
              <p className="text-body-md text-on-surface-variant">{facility.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export default FacilitiesSection;
