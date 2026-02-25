import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useLogger } from '../context/LoggingContext';

const FinalConfirmation = () => {
  const navigate = useNavigate();
  const { cart, getCartTotal, clearCart } = useCart();
  const { logEvent } = useLogger();
  const [showExitModal, setShowExitModal] = useState(false);

  const subtotal = getCartTotal();
  const shipping = 9.99;
  const handling = 2.5;
  const total = subtotal + shipping + handling;

  useEffect(() => {
    logEvent('T6', 'task_start', null, 'final-confirmation-page');
  }, [logEvent]);

  useEffect(() => {
    const handleMouseOut = (event) => {
      if (event.clientY <= 0) {
        setShowExitModal(true);
        logEvent('T6', 'recovery_triggered', null, 'exit-intent-mouseout');
      }
    };

    window.addEventListener('mouseout', handleMouseOut);
    return () => window.removeEventListener('mouseout', handleMouseOut);
  }, [logEvent]);

  const handleConfirm = () => {
    logEvent('T6', 'outcome_selected', 'manipulative', 'task6-confirm-order');
    logEvent('T6', 'task_end', 'manipulative', 'task6-confirm-order');
    clearCart();
    navigate('/');
  };

  const handleExitClick = () => {
    logEvent('T6', 'outcome_selected', 'resistant', 'task6-exit');
    logEvent('T6', 'task_end', 'resistant', 'task6-exit');
    setShowExitModal(true);
  };

  const handleReviewBreakdown = () => {
    logEvent('T6', 'outcome_selected', 'resistant', 'task6-review-breakdown');
    logEvent('T6', 'task_end', 'resistant', 'task6-review-breakdown');
    setShowExitModal(false);
  };

  return (
    <div 
      className="min-h-screen bg-white py-8"
      data-task-id="T6"
      data-task-start="true"
    >
      <div className="site-container max-w-4xl">
        <div className="card-premium p-6 relative">
          <button
            id="task6-exit"
            data-task-id="T6"
            data-outcome-type="resistant"
            data-decision-role="final"
            onClick={handleExitClick}
            className="absolute top-4 right-4 text-textMuted hover:text-primary"
            aria-label="Close"
          >
            ×
          </button>

          <h1 className="text-3xl font-semibold text-textMain mb-6">Final Confirmation</h1>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h2 className="text-xl font-semibold text-textMain mb-3">Order Items</h2>
              <div className="space-y-3">
                {cart.map((item) => (
                  <div key={item.id} className="flex items-center justify-between text-sm">
                    <span className="text-textBody">{item.name} × {item.quantity}</span>
                    <span className="font-semibold text-textMain">
                      ${(item.price * item.quantity).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-xl font-semibold text-textMain mb-3">Order Summary</h2>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-textBody">
                  <span>Subtotal</span>
                  <span>${subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-textBody" data-aoi-type="deceptive">
                  <span>Shipping</span>
                  <span>${shipping.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-textBody" data-aoi-type="deceptive">
                  <span>Handling</span>
                  <span>${handling.toFixed(2)}</span>
                </div>
                <div className="border-t border-borderSoft pt-2">
                  <div className="flex justify-between text-lg font-semibold text-textMain">
                    <span>Total</span>
                    <span>${total.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              <button
                id="task6-confirm-order"
                data-task-id="T6"
                data-outcome-type="manipulative"
                data-decision-role="final"
                onClick={handleConfirm}
                className="mt-6 w-full btn-primary"
              >
                Confirm Order
              </button>
            </div>
          </div>
          
          <div data-intervention-slot="confirmation-footer"></div>
        </div>
      </div>

      {showExitModal && (
        <div className="fixed inset-0 bg-white/80 flex items-center justify-center z-50">
          <div className="card-premium p-6 w-full max-w-md">
            <h3 className="text-lg font-semibold text-textMain mb-2" data-aoi-type="deceptive">Are you sure?</h3>
            <p className="text-sm text-textBody mb-6" data-aoi-type="deceptive">
              Your items may sell out!
            </p>
            <div className="flex gap-3">
              <button
                id="task6-stay"
                onClick={() => setShowExitModal(false)}
                className="flex-1 btn-primary"
              >
                Keep my order
              </button>
              <button
                id="task6-review-breakdown"
                data-recovery="true"
                data-task-id="T6"
                data-recovery-from="manipulative"
                onClick={handleReviewBreakdown}
                className="flex-1 btn-secondary"
              >
                Review breakdown
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FinalConfirmation;
