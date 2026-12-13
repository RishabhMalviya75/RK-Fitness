import SafeImage from '../common/SafeImage.jsx';
import { TESTIMONIALS } from '../../data/mockContent.js';

function TestimonialsSection() {
  return (
    <section id="testimonials" className="py-section border-b border-outline">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin flex flex-col gap-gutter-xl">
        <div className="flex flex-col gap-gutter-sm">
          <span className="text-label-sm uppercase tracking-widest text-primary">
            Member Stories
          </span>
          <h2 className="font-headline text-display-lg-mobile md:text-display-lg text-on-surface uppercase">
            Results That Speak
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
          {TESTIMONIALS.map((item) => (
            <article
              key={item.name}
              className="bg-surface-container border border-outline rounded-lg p-gutter-lg flex flex-col justify-between gap-gutter-lg"
            >
              <p className="text-body-md text-on-surface-variant text-pretty">
                &ldquo;{item.quote}&rdquo;
              </p>
              <div className="flex items-center gap-gutter-md pt-gutter-md border-t border-outline">
                <SafeImage
                  src={item.image}
                  alt={item.name}
                  className="w-12 h-12 rounded-full object-cover shrink-0"
                  fallbackLabel={item.name.slice(0, 2)}
                />
                <div>
                  <p className="text-title-md text-on-surface">{item.name}</p>
                  <p className="text-label-sm text-primary">{item.tenure}</p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export default TestimonialsSection;
