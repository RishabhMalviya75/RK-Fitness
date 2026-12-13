import Button from './Button.jsx';
import StatusBadge from './StatusBadge.jsx';
import { formatCurrencyINR, formatDurationMonths } from '../../utils/formatters.js';

function PlanCard({
  plan,
  variant = 'full',
  ctaTo = '/register',
  ctaLabel,
  onSelect,
}) {
  const isRecommended = Boolean(plan.isRecommended);
  const benefits =
    variant === 'preview' && plan.previewBenefits?.length
      ? plan.previewBenefits
      : plan.benefits || [];

  const resolvedCtaLabel =
    ctaLabel || (variant === 'preview' ? 'Join Now' : 'Join Membership');

  const cardBorder = isRecommended ? 'border-2 border-primary' : 'border border-outline';
  const cardGap = variant === 'preview' ? 'gap-gutter-lg' : 'gap-gutter-xl';

  return (
    <article
      className={`bg-surface-container ${cardBorder} rounded-lg p-gutter-xl flex flex-col justify-between ${cardGap}`}
    >
      {variant === 'preview' ? (
        <div className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h3 className="font-headline text-headline-md text-on-surface uppercase">
              {plan.name}
            </h3>
            {isRecommended ? <StatusBadge variant="primary">Recommended</StatusBadge> : null}
          </div>
          <p className="font-mono text-mono-lg text-on-surface tabular-nums">
            {formatCurrencyINR(plan.price)}{' '}
            <span className="font-body text-body-md text-on-surface-variant">
              / {formatDurationMonths(plan.durationInMonths)}
            </span>
          </p>
          <ul className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-outline">
            {benefits.map((item) => (
              <li
                key={item}
                className={`flex items-center gap-gutter-sm text-body-md ${
                  isRecommended ? 'text-on-surface' : 'text-on-surface-variant'
                }`}
              >
                <span
                  className="material-symbols-outlined text-primary text-title-md shrink-0"
                  aria-hidden="true"
                >
                  check_circle
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface uppercase">
                {plan.name}
              </h2>
              {isRecommended ? <StatusBadge variant="primary">Recommended</StatusBadge> : null}
            </div>
            <p
              className={`text-body-md ${
                isRecommended ? 'text-on-primary-container' : 'text-on-surface-variant'
              }`}
            >
              {plan.description}
            </p>
          </div>

          <div className="flex items-center gap-gutter-sm pb-gutter-lg border-b border-outline">
            <span
              className={`font-mono text-display-lg-mobile md:text-display-lg tabular-nums ${
                isRecommended ? 'text-primary' : 'text-on-surface'
              }`}
            >
              {formatCurrencyINR(plan.price)}
            </span>
            <span className="text-body-md text-on-surface-variant">
              / {formatDurationMonths(plan.durationInMonths)}
            </span>
          </div>

          <ul className="flex flex-col gap-gutter-md">
            {benefits.map((item) => (
              <li
                key={item}
                className={`flex items-start gap-gutter-sm text-body-md ${
                  isRecommended ? 'text-on-surface' : 'text-on-surface-variant'
                }`}
              >
                <span
                  className="material-symbols-outlined text-primary shrink-0"
                  aria-hidden="true"
                >
                  check_circle
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {onSelect ? (
        <Button
          variant={isRecommended ? 'primary' : 'card'}
          fullWidth
          onClick={() => onSelect(plan)}
        >
          {resolvedCtaLabel}
        </Button>
      ) : (
        <Button
          to={ctaTo}
          state={{ selectedPlanId: plan.id }}
          variant={isRecommended ? 'primary' : 'card'}
          fullWidth
        >
          {resolvedCtaLabel}
        </Button>
      )}
    </article>
  );
}

export default PlanCard;
