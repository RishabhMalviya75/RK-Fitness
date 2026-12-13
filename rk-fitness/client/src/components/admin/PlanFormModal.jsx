import { useEffect, useRef, useState } from 'react';
import Modal from '../common/Modal.jsx';
import Button from '../common/Button.jsx';
import AlertBanner from '../common/AlertBanner.jsx';

const MAX_NAME = 80;
const MAX_DURATION = 120;
const MAX_DESCRIPTION = 500;
const MAX_BENEFITS = 20;

const buildInitialForm = (plan) => ({
  name: plan?.name || '',
  durationInMonths: plan?.durationInMonths !== undefined ? String(plan.durationInMonths) : '',
  price: plan?.price !== undefined ? String(plan.price) : '',
  description: plan?.description || '',
  benefitsText: Array.isArray(plan?.benefits) ? plan.benefits.join('\n') : '',
  isRecommended: Boolean(plan?.isRecommended),
  isActive: plan ? plan.isActive !== false : true,
});

function validatePlanForm(form) {
  const errors = {};
  const name = form.name.trim();
  if (name.length < 2 || name.length > MAX_NAME) {
    errors.name = 'Plan name must be between 2 and 80 characters.';
  }

  const duration = Number(form.durationInMonths);
  if (
    form.durationInMonths.trim() === '' ||
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > MAX_DURATION
  ) {
    errors.durationInMonths = 'Duration must be a whole number between 1 and 120 months.';
  }

  const price = Number(form.price);
  if (form.price.trim() === '' || !Number.isFinite(price) || price < 0) {
    errors.price = 'Price must be a valid number of 0 or greater (in INR).';
  }

  const description = form.description.trim();
  if (description.length < 1 || description.length > MAX_DESCRIPTION) {
    errors.description = 'Description must be between 1 and 500 characters.';
  }

  const benefits = form.benefitsText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (benefits.length > MAX_BENEFITS) {
    errors.benefitsText = 'You can add at most 20 benefits.';
  }

  return {
    errors,
    payload: {
      name,
      durationInMonths: duration,
      price,
      description,
      benefits,
      isRecommended: Boolean(form.isRecommended),
      isActive: Boolean(form.isActive),
    },
  };
}

function PlanFormModal({ isOpen, plan = null, onClose, onSubmit }) {
  const [form, setForm] = useState(() => buildInitialForm(plan));
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      setForm(buildInitialForm(plan));
      setFieldErrors({});
      setSubmitError('');
      setSubmitting(false);
      submittingRef.current = false;
    }
  }, [isOpen, plan]);

  const isEditing = Boolean(plan);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submittingRef.current) return;

    const { errors, payload } = validatePlanForm(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setSubmitError('');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError('');
    try {
      await onSubmit(payload);
    } catch (err) {
      setSubmitError(err.message || 'Could not save plan.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={submitting ? () => {} : onClose}
      title={isEditing ? 'Edit Membership Plan' : 'Add Membership Plan'}
    >
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
        {submitError ? <AlertBanner variant="error" message={submitError} /> : null}

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="plan-name" className="text-label-lg text-on-surface">
            Plan Name
          </label>
          <input
            id="plan-name"
            type="text"
            autoFocus
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="e.g. Quarterly Performance"
            className="w-full bg-surface-container-low border border-outline-variant focus:border-primary rounded px-gutter-md py-2 text-body-md text-on-surface"
          />
          {fieldErrors.name ? (
            <p className="text-label-sm text-error" role="alert">
              {fieldErrors.name}
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="plan-price" className="text-label-lg text-on-surface">
              Price (INR)
            </label>
            <input
              id="plan-price"
              type="number"
              min="0"
              step="1"
              value={form.price}
              onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))}
              placeholder="2499"
              className="w-full bg-surface-container-low border border-outline-variant focus:border-primary rounded px-gutter-md py-2 text-body-md text-on-surface font-mono"
            />
            {fieldErrors.price ? (
              <p className="text-label-sm text-error" role="alert">
                {fieldErrors.price}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="plan-duration" className="text-label-lg text-on-surface">
              Duration (Months)
            </label>
            <input
              id="plan-duration"
              type="number"
              min="1"
              max="120"
              step="1"
              value={form.durationInMonths}
              onChange={(e) => setForm((prev) => ({ ...prev, durationInMonths: e.target.value }))}
              placeholder="3"
              className="w-full bg-surface-container-low border border-outline-variant focus:border-primary rounded px-gutter-md py-2 text-body-md text-on-surface font-mono"
            />
            {fieldErrors.durationInMonths ? (
              <p className="text-label-sm text-error" role="alert">
                {fieldErrors.durationInMonths}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="plan-description" className="text-label-lg text-on-surface">
            Description
          </label>
          <textarea
            id="plan-description"
            rows={2}
            value={form.description}
            onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
            placeholder="Brief summary of what this plan offers"
            className="w-full bg-surface-container-low border border-outline-variant focus:border-primary rounded px-gutter-md py-2 text-body-md text-on-surface"
          />
          {fieldErrors.description ? (
            <p className="text-label-sm text-error" role="alert">
              {fieldErrors.description}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="plan-benefits" className="text-label-lg text-on-surface">
            Benefits (one per line, max 20)
          </label>
          <textarea
            id="plan-benefits"
            rows={3}
            value={form.benefitsText}
            onChange={(e) => setForm((prev) => ({ ...prev, benefitsText: e.target.value }))}
            placeholder={'Full gym floor access\nLocker room & showers'}
            className="w-full bg-surface-container-low border border-outline-variant focus:border-primary rounded px-gutter-md py-2 text-body-md text-on-surface"
          />
          {fieldErrors.benefitsText ? (
            <p className="text-label-sm text-error" role="alert">
              {fieldErrors.benefitsText}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-gutter-lg">
          <label className="inline-flex items-center gap-gutter-xs cursor-pointer">
            <input
              type="checkbox"
              checked={form.isRecommended}
              onChange={(e) => setForm((prev) => ({ ...prev, isRecommended: e.target.checked }))}
              className="rounded border-outline-variant bg-surface-container-low text-primary focus:ring-primary"
            />
            <span className="text-body-md text-on-surface">Recommended</span>
          </label>

          <label
            className={`inline-flex items-center gap-gutter-xs ${
              isEditing ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
            }`}
          >
            <input
              type="checkbox"
              checked={form.isActive}
              disabled={isEditing}
              aria-describedby={isEditing ? 'plan-active-help' : undefined}
              onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
              className="rounded border-outline-variant bg-surface-container-low text-primary focus:ring-primary"
            />
            <span className="text-body-md text-on-surface">Active</span>
          </label>
        </div>

        {isEditing ? (
          <p id="plan-active-help" className="text-label-sm text-on-surface-variant">
            Use the Activate or Deactivate action on the plan card to change public availability.
            Deactivation always requires confirmation.
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
          <Button variant="secondary" size="sm" disabled={submitting} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={submitting}>
            {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Plan'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default PlanFormModal;
