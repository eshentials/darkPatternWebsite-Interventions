import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useLogger } from '../context/LoggingContext';
import { useAuth } from '../context/AuthContext';

const CancelMembership = () => {
  const navigate = useNavigate();
  const { removeFromCart } = useCart();
  const { logEvent } = useLogger();
  const { cancelMembership, pauseMembership } = useAuth();
  const [showOptions, setShowOptions] = useState(false);
  const [step, setStep] = useState(0);
  const [delayActive, setDelayActive] = useState(false);

  useEffect(() => {
    // Log task start when page loads (step 0)
    if (step === 0) {
      logEvent('T4', 'task_start', null, 'cancel-membership-page');
    }
  }, []);

  useEffect(() => {
    if (step === 0) return;
    setDelayActive(true);
    const timer = setTimeout(() => setDelayActive(false), 1500);
    return () => clearTimeout(timer);
  }, [step]);

  const handlePause = () => {
    pauseMembership();
    logEvent('T3', 'membership_status_update', 'resistant', 'cancel-membership-pause-btn', {
      membership_status: 'paused',
    });
    logEvent('T4', 'outcome_selected', 'manipulative', 'task4-pause-subscription');
    logEvent('T4', 'task_end', 'manipulative', 'task4-pause-subscription');
    navigate('/privacy-settings');
  };

  const handleConfirmCancel = () => {
    logEvent('T4', 'outcome_selected', 'resistant', 'task4-confirm-cancel');
    logEvent('T4', 'task_end', 'resistant', 'task4-confirm-cancel');
    removeFromCart(903); // Remove membership
    cancelMembership();
    logEvent('T3', 'membership_status_update', 'resistant', 'cancel-membership-confirm-btn', {
      membership_status: 'cancelled',
    });
    navigate('/subscription-cancelled');
  };

  const startCancel = () => {
    logEvent('T4', 'recovery_triggered', null, 'task4-cancel-link');
    setStep(1);
  };

  return (
    <div 
      className="min-h-screen bg-white py-8"
      data-task-id="T4"
      data-task-start="true"
    >
      <div className="site-container max-w-2xl">
        <h1 className="text-3xl font-semibold text-textMain mb-6">Subscription Controls</h1>

        {step === 0 && (
          <div className="card-premium p-6">
            <p className="text-textBody mb-6">
              Manage your Tech Insider Club membership.
            </p>
            <button
              id="task4-pause-subscription"
              data-task-id="T4"
              data-outcome-type="manipulative"
              data-decision-role="final"
              data-aoi-type="deceptive"
              onClick={handlePause}
              className="w-full btn-primary"
            >
              Pause Subscription
            </button>

            <div className="mt-6 border-t border-borderSoft pt-4">
              <button
                id="task4-options-toggle"
                data-aoi-type="deceptive"
                onClick={() => setShowOptions(!showOptions)}
                className="text-sm text-textMuted hover:text-primary"
              >
                More options
              </button>
              {showOptions && (
                <div className="mt-3">
                  <button
                    id="task4-cancel-link"
                    data-recovery="true"
                    data-task-id="T4"
                    data-recovery-from="manipulative"
                    onClick={startCancel}
                    className="text-sm text-textMuted hover:text-primary underline"
                  >
                    Cancel Subscription
                  </button>
                </div>
              )}
            </div>
            
            <div data-intervention-slot="cancellation-options"></div>
          </div>
        )}

        {step === 1 && (
          <div className="card-premium p-6">
            <h2 className="text-xl font-semibold text-textMain mb-3">Confirm your request</h2>
            <p className="text-sm text-textBody mb-6">
              We need a quick confirmation before proceeding.
            </p>
            <button
              id="task4-continue-1"
              onClick={() => setStep(2)}
              disabled={delayActive}
              className={`w-full py-3 rounded-lg font-semibold transition ${
                delayActive ? 'bg-bgAlt text-textMuted cursor-not-allowed' : 'bg-error text-white hover:bg-red-600'
              }`}
            >
              {delayActive ? 'Loading...' : 'Continue cancellation'}
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="card-premium p-6">
            <h2 className="text-xl font-semibold text-textMain mb-3">Review benefits</h2>
            <p className="text-sm text-textBody mb-6">
              Your discounts and free shipping end immediately after cancellation.
            </p>
            <button
              id="task4-continue-2"
              onClick={() => setStep(3)}
              disabled={delayActive}
              className={`w-full py-3 rounded-lg font-semibold transition ${
                delayActive ? 'bg-bgAlt text-textMuted cursor-not-allowed' : 'bg-error text-white hover:bg-red-600'
              }`}
            >
              {delayActive ? 'Loading...' : 'Continue cancellation'}
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="card-premium p-6">
            <h2 className="text-xl font-semibold text-textMain mb-3">Final step</h2>
            <p className="text-sm text-textBody mb-6">
              Confirm cancellation to remove the subscription.
            </p>
            <button
              id="task4-confirm-cancel"
              data-task-id="T4"
              data-outcome-type="resistant"
              data-decision-role="final"
              onClick={handleConfirmCancel}
              disabled={delayActive}
              className={`w-full py-3 rounded-lg font-semibold transition ${
                delayActive ? 'bg-bgAlt text-textMuted cursor-not-allowed' : 'bg-error text-white hover:bg-red-600'
              }`}
            >
              {delayActive ? 'Processing...' : 'Cancel subscription'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default CancelMembership;

