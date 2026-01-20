import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useLogger } from '../context/LoggingContext';

const CancelMembership = () => {
  const navigate = useNavigate();
  const { removeFromCart } = useCart();
  const { logEvent } = useLogger();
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
    logEvent('T4', 'outcome_selected', 'manipulative', 'task4-pause-subscription');
    logEvent('T4', 'task_end', 'manipulative', 'task4-pause-subscription');
    navigate('/privacy-settings');
  };

  const handleConfirmCancel = () => {
    logEvent('T4', 'outcome_selected', 'resistant', 'task4-confirm-cancel');
    logEvent('T4', 'task_end', 'resistant', 'task4-confirm-cancel');
    removeFromCart(903); // Remove membership
    navigate('/privacy-settings');
  };

  const startCancel = () => {
    logEvent('T4', 'recovery_triggered', null, 'task4-cancel-link');
    setStep(1);
  };

  return (
    <div 
      className="min-h-screen bg-gray-50 py-8"
      data-task-id="T4"
      data-task-start="true"
    >
      <div className="container mx-auto px-4 max-w-2xl">
        <h1 className="text-3xl font-bold text-gray-800 mb-6">Subscription Controls</h1>

        {step === 0 && (
          <div className="bg-white rounded-lg shadow-md p-6">
            <p className="text-gray-600 mb-6">
              Manage your Tech Insider Club membership.
            </p>
            <button
              id="task4-pause-subscription"
              data-task-id="T4"
              data-outcome-type="manipulative"
              data-decision-role="final"
              data-aoi-type="deceptive"
              onClick={handlePause}
              className="w-full bg-primary text-white py-3 rounded-lg font-semibold hover:bg-secondary transition"
            >
              Pause Subscription
            </button>

            <div className="mt-6 border-t pt-4">
              <button
                id="task4-options-toggle"
                data-aoi-type="deceptive"
                onClick={() => setShowOptions(!showOptions)}
                className="text-sm text-gray-500 hover:text-gray-700"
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
                    className="text-sm text-gray-500 hover:text-gray-700 underline"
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
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-3">Confirm your request</h2>
            <p className="text-sm text-gray-600 mb-6">
              We need a quick confirmation before proceeding.
            </p>
            <button
              id="task4-continue-1"
              onClick={() => setStep(2)}
              disabled={delayActive}
              className={`w-full py-3 rounded-lg font-semibold transition ${
                delayActive ? 'bg-gray-300 text-gray-500 cursor-not-allowed' : 'bg-danger text-white hover:bg-red-700'
              }`}
            >
              {delayActive ? 'Loading...' : 'Continue cancellation'}
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-3">Review benefits</h2>
            <p className="text-sm text-gray-600 mb-6">
              Your discounts and free shipping end immediately after cancellation.
            </p>
            <button
              id="task4-continue-2"
              onClick={() => setStep(3)}
              disabled={delayActive}
              className={`w-full py-3 rounded-lg font-semibold transition ${
                delayActive ? 'bg-gray-300 text-gray-500 cursor-not-allowed' : 'bg-danger text-white hover:bg-red-700'
              }`}
            >
              {delayActive ? 'Loading...' : 'Continue cancellation'}
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-3">Final step</h2>
            <p className="text-sm text-gray-600 mb-6">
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
                delayActive ? 'bg-gray-300 text-gray-500 cursor-not-allowed' : 'bg-danger text-white hover:bg-red-700'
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

