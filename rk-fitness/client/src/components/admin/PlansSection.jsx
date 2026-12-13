import { useCallback, useEffect, useState } from 'react';
import {
  createAdminPlan,
  getAdminPlans,
  updateAdminPlan,
  updateAdminPlanStatus,
} from '../../services/adminService.js';
import { formatCurrencyINR, formatDurationMonths } from '../../utils/formatters.js';
import AlertBanner from '../common/AlertBanner.jsx';
import Button from '../common/Button.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import PlanFormModal from './PlanFormModal.jsx';
import {
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  LoadingState,
} from './AdminStateViews.jsx';

function PlansSection({ createTrigger = 0 }) {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [confirmPlan, setConfirmPlan] = useState(null);
  const [togglingId, setTogglingId] = useState(null);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await getAdminPlans();
      setPlans(list);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  useEffect(() => {
    if (createTrigger > 0) {
      setEditingPlan(null);
      setModalOpen(true);
    }
  }, [createTrigger]);

  const handleOpenCreate = () => {
    setEditingPlan(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (plan) => {
    setEditingPlan(plan);
    setModalOpen(true);
  };

  const handleSavePlan = async (payload) => {
    if (editingPlan) {
      await updateAdminPlan(editingPlan.id, payload);
      setNotice({ variant: 'success', message: `Plan "${payload.name}" updated.` });
    } else {
      await createAdminPlan(payload);
      setNotice({ variant: 'success', message: `Plan "${payload.name}" created.` });
    }
    setModalOpen(false);
    setEditingPlan(null);
    await loadPlans();
  };

  const handleToggleStatus = async (plan, nextActive) => {
    setTogglingId(plan.id);
    setNotice(null);
    try {
      await updateAdminPlanStatus(plan.id, nextActive);
      setNotice({
        variant: 'success',
        message: `Plan "${plan.name}" is now ${nextActive ? 'active' : 'inactive'}.`,
      });
      setConfirmPlan(null);
      await loadPlans();
    } catch (err) {
      setNotice({ variant: 'error', message: err.message });
      setConfirmPlan(null);
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <section aria-label="Membership Plan Management" className="flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <p className="text-body-md text-on-surface-variant">
          Manage membership plans, pricing (INR), and public availability. Existing memberships and
          payments remain unaffected.
        </p>
        <Button variant="primary" size="sm" onClick={handleOpenCreate}>
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            add
          </span>
          <span>Create Plan</span>
        </Button>
      </div>

      {notice ? <AlertBanner variant={notice.variant} message={notice.message} /> : null}

      {loading ? (
        <LoadingState label="Loading membership plans..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadPlans} />
      ) : plans.length === 0 ? (
        <EmptyState
          title="No membership plans"
          description="Create your first membership plan to make it available."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-lg items-stretch">
          {plans.map((plan) => (
            <article
              key={plan.id}
              className={`bg-surface-container rounded-lg p-gutter-lg flex flex-col justify-between gap-gutter-md border ${
                plan.isRecommended ? 'border-primary' : 'border-outline'
              }`}
            >
              <div className="flex flex-col gap-gutter-md">
                <div className="flex items-start justify-between gap-gutter-sm">
                  <div className="min-w-0">
                    <h2 className="font-headline text-headline-md text-on-surface uppercase truncate">
                      {plan.name}
                    </h2>
                    <p className="font-mono text-mono-lg text-primary tabular-nums">
                      {formatCurrencyINR(plan.price)}{' '}
                      <span className="font-body text-body-md text-on-surface-variant">
                        / {formatDurationMonths(plan.durationInMonths)}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-gutter-xs shrink-0">
                    <StatusBadge variant={plan.isActive ? 'success' : 'error'}>
                      {plan.isActive ? 'Active' : 'Inactive'}
                    </StatusBadge>
                    {plan.isRecommended ? (
                      <StatusBadge variant="primary">Recommended</StatusBadge>
                    ) : null}
                  </div>
                </div>

                <p className="text-body-md text-on-surface-variant">{plan.description}</p>

                {Array.isArray(plan.benefits) && plan.benefits.length > 0 ? (
                  <ul className="flex flex-col gap-gutter-xs text-body-md text-on-surface list-disc list-inside">
                    {plan.benefits.map((benefit, index) => (
                      <li key={`${plan.id}-benefit-${index}`}>{benefit}</li>
                    ))}
                  </ul>
                ) : null}
              </div>

              <div className="flex items-center gap-gutter-sm pt-gutter-sm border-t border-outline">
                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  onClick={() => handleOpenEdit(plan)}
                >
                  Edit Plan
                </Button>
                {plan.isActive ? (
                  <Button
                    variant="card"
                    size="sm"
                    className="flex-1"
                    disabled={togglingId === plan.id}
                    onClick={() => setConfirmPlan(plan)}
                  >
                    Deactivate
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1"
                    disabled={togglingId === plan.id}
                    onClick={() => handleToggleStatus(plan, true)}
                  >
                    {togglingId === plan.id ? 'Activating...' : 'Activate'}
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <PlanFormModal
        isOpen={modalOpen}
        plan={editingPlan}
        onClose={() => {
          setModalOpen(false);
          setEditingPlan(null);
        }}
        onSubmit={handleSavePlan}
      />

      <ConfirmationDialog
        isOpen={Boolean(confirmPlan)}
        title="Deactivate Membership Plan"
        message={
          confirmPlan
            ? `Deactivating "${confirmPlan.name}" hides it from public listings and blocks new purchases. Existing memberships and payments will not be altered.`
            : ''
        }
        confirmLabel="Deactivate Plan"
        confirming={Boolean(confirmPlan && togglingId === confirmPlan.id)}
        onConfirm={() => confirmPlan && handleToggleStatus(confirmPlan, false)}
        onCancel={() => setConfirmPlan(null)}
      />
    </section>
  );
}

export default PlansSection;
