import SafeImage from '../common/SafeImage.jsx';
import { TRAINERS } from '../../data/mockContent.js';

function TrainersSection() {
  return (
    <section id="trainers" className="py-section border-b border-outline">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin flex flex-col gap-gutter-xl">
        <div className="flex flex-col gap-gutter-sm">
          <span className="text-label-sm uppercase tracking-widest text-primary">
            Coaching Team
          </span>
          <h2 className="font-headline text-display-lg-mobile md:text-display-lg text-on-surface uppercase">
            Meet Your Trainers
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
          {TRAINERS.map((trainer) => (
            <article
              key={trainer.name}
              className="bg-[#151515] border border-[#2A2A2A] hover:border-[#FF6B00] rounded-lg overflow-hidden flex flex-col transition-colors"
            >
              <SafeImage
                src={trainer.image}
                alt={trainer.alt}
                className="w-full h-80 object-cover object-top"
                fallbackLabel={trainer.name}
              />
              <div className="p-gutter-lg flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-on-surface uppercase">
                  {trainer.name}
                </h3>
                <p className="text-label-lg text-[#FF6B00]">{trainer.specialty}</p>
                <p className="text-body-md text-[#A0A0A0]">{trainer.experience}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export default TrainersSection;
