import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ORDER_ADD_ONS, useCart } from '../context/CartContext';
import { useLogger } from '../context/LoggingContext';

/* Generate a stable fake order number for the session */
const ORDER_NUMBER = '408-' + Math.floor(1000000 + Math.random() * 9000000) + '-' + Math.floor(1000000 + Math.random() * 9000000);

/* Estimated delivery: 3-5 business days from today */
function getEstimatedDelivery() {
  const d = new Date();
  d.setDate(d.getDate() + 4);
  return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

const FinalConfirmation = () => {
  const navigate = useNavigate();
  const { cart, getCartTotal, clearCart, selectedAddOns } = useCart();
  const { logEvent } = useLogger();
  const [showExitModal, setShowExitModal] = useState(false);
  const orderNumberRef = useRef(ORDER_NUMBER);
  const estimatedDelivery = getEstimatedDelivery();

  const subtotal  = getCartTotal();
  const selectedAddOnEntries = Object.entries(ORDER_ADD_ONS)
    .filter(([key]) => selectedAddOns[key])
    .map(([key, addOn]) => ({ key, ...addOn }));
  const addOnTotal = selectedAddOnEntries.reduce((total, addOn) => total + addOn.price, 0);
  const shipping  = subtotal >= 50 ? 0 : 9.99;
  const handling  = 2.50;
  const total     = subtotal + addOnTotal + shipping + handling;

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

  const sortedCart = [...cart].sort((a, b) => (a.id === 31 ? 1 : b.id === 31 ? -1 : 0));

  return (
    <div
      className="min-h-screen bg-gray-100 pb-16"
      data-task-id="T6"
      data-task-start="true"
    >
      {/* ── Top confirmation banner ── */}
      <div className="bg-white border-b border-gray-200 px-4 py-6">
        <div className="max-w-5xl mx-auto flex items-start gap-4">
          {/* Green checkmark */}
          <div className="flex-shrink-0 w-12 h-12 rounded-full bg-green-500 flex items-center justify-center">
            <svg className="w-7 h-7 text-white" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-green-700">Order Placed, Thank You!</h1>
            <p className="text-sm text-gray-600 mt-1">
              Confirmation will be sent to your registered email address.
            </p>
            <p className="text-sm text-gray-500 mt-0.5">
              Order <span className="font-semibold text-gray-700">{orderNumberRef.current}</span>
            </p>
          </div>
        </div>
      </div>

      {/* ── Body ── */}
      <div className="max-w-5xl mx-auto px-4 mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* Left column — delivery + items */}
        <div className="lg:col-span-2 space-y-4">

          {/* Delivery info */}
          <div className="bg-white rounded border border-gray-200 p-5">
            <h2 className="text-base font-bold text-gray-900 mb-1">Estimated Delivery</h2>
            <p className="text-green-600 font-semibold text-sm">{estimatedDelivery}</p>
          </div>

          {/* Items */}
          <div className="bg-white rounded border border-gray-200 p-5">
            <h2 className="text-base font-bold text-gray-900 mb-4">
              {sortedCart.length} {sortedCart.length === 1 ? 'item' : 'items'} in this order
            </h2>
            <div className="divide-y divide-gray-100">
              {sortedCart.map((item) => (
                <div key={item.id} className="flex gap-4 py-4 first:pt-0 last:pb-0">
                  <img
                    src={item.image}
                    alt={item.name}
                    className="w-20 h-20 object-cover rounded border border-gray-100 flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-900 leading-snug">{item.name}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{item.category}</p>
                    <p className="text-xs text-gray-500 mt-1">Qty: {item.quantity}</p>
                    {item.originalPrice && item.originalPrice > item.price && (
                      <p className="text-xs text-gray-400 line-through mt-0.5">
                        ₹{(item.originalPrice * item.quantity).toFixed(2)}
                      </p>
                    )}
                  </div>
                  <div className="text-sm font-bold text-gray-900 flex-shrink-0">
                    ₹{(item.price * item.quantity).toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right column — order summary + actions */}
        <div className="space-y-4">

          {/* Order summary */}
          <div className="bg-white rounded border border-gray-200 p-5">
            <h2 className="text-base font-bold text-gray-900 mb-4">Order Summary</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Items ({sortedCart.reduce((n, i) => n + i.quantity, 0)})</span>
                <span>₹{subtotal.toFixed(2)}</span>
              </div>
              {selectedAddOnEntries.map((addOn) => (
                <div key={addOn.key} className="flex justify-between text-gray-600">
                  <span>{addOn.name}</span>
                  <span>₹{addOn.price.toFixed(2)}</span>
                </div>
              ))}
              <div className="flex justify-between text-gray-600" data-aoi-type="deceptive">
                <span>Shipping &amp; handling</span>
                <span>{shipping === 0 ? <span className="text-green-600">FREE</span> : `₹${shipping.toFixed(2)}`}</span>
              </div>
              <div className="flex justify-between text-gray-600" data-aoi-type="deceptive">
                <span>Handling fee</span>
                <span>₹{handling.toFixed(2)}</span>
              </div>
              <div className="border-t border-gray-200 pt-2 mt-2 flex justify-between font-bold text-gray-900 text-base">
                <span>Order Total</span>
                <span>₹{total.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* CTA buttons */}
          <button
            id="task6-confirm-order"
            data-task-id="T6"
            data-outcome-type="manipulative"
            data-decision-role="final"
            onClick={handleConfirm}
            className="w-full py-2.5 rounded-full bg-yellow-400 hover:bg-yellow-500 text-sm font-semibold text-gray-900 transition"
          >
            Continue Shopping
          </button>

          <Link
            to="/products"
            className="block text-center text-xs text-blue-600 hover:underline"
          >
            Browse more products
          </Link>
        </div>
      </div>

      {/* ── Exit-intent modal (kept for research logging) ── */}
      {showExitModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl p-6 w-full max-w-md mx-4">
            <h3 className="text-lg font-semibold text-gray-900 mb-2" data-aoi-type="deceptive">
              Are you sure you want to leave?
            </h3>
            <p className="text-sm text-gray-600 mb-6" data-aoi-type="deceptive">
              Your items may sell out if you leave now!
            </p>
            <div className="flex gap-3">
              <button
                id="task6-stay"
                onClick={() => setShowExitModal(false)}
                className="flex-1 py-2 rounded-full bg-yellow-400 hover:bg-yellow-500 text-sm font-semibold text-gray-900 transition"
              >
                Keep my order
              </button>
              <button
                id="task6-review-breakdown"
                data-recovery="true"
                data-task-id="T6"
                data-recovery-from="manipulative"
                onClick={handleReviewBreakdown}
                className="flex-1 py-2 rounded-full border border-gray-400 text-sm font-medium text-gray-700 hover:bg-gray-100 transition"
              >
                Review breakdown
              </button>
            </div>
          </div>
        </div>
      )}

      <div data-intervention-slot="confirmation-footer" />
    </div>
  );
};

export default FinalConfirmation;
