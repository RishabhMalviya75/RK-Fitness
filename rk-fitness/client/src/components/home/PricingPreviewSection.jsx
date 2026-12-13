import { Link } from 'react-router-dom';
import PlanCard from '../common/PlanCard.jsx';
import { PLACEHOLDER_PLANS } from '../../data/mockContent.js';

function PricingPreviewSection() {
  return (
    <section
      id="membership-preview"
      className="py-section bg-surface-container-low border-b border-outline"
    >
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin flex flex-col gap-gutter-xl">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <span className="text-label-sm uppercase tracking-widest text-primary">
              Membership Plans
            </span>
            <h2 className="font-headline text-display-lg-mobile md:text-display-lg text-on-surface uppercase">
              Simple, Transparent Pricing
            </h2>
          </div>
          <Link
            to="/plans"
            className="text-label-lg text-primary hover:text-primary-hover inline-flex items-center gap-1 transition-colors duration-state-change"
          >
            <span>Compare All Plans</span>
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_forward
            </span>
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg items-stretch">
          {PLACEHOLDER_PLANS.map((plan) => (
            <PlanCard key={plan.id} plan={plan} variant="preview" ctaTo="/register" />
          ))}
        </div>
      </div>
    </section>
  );
}

export default PricingPreviewSection;
