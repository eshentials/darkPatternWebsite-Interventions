import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useLogger } from '../context/LoggingContext';
import { useIntervention } from '../context/InterventionContext';
import { StaticIntervention, TemporalIntervention } from '../components/Interventions';

const Cart = () => {
  const { cart, removeFromCart, updateQuantity, getCartTotal, addToCart } = useCart();
  const { logEvent } = useLogger();
  const { checkIntervention, activeInterventions, dismissIntervention } = useIntervention();
  const navigate = useNavigate();
  const [showAddOnModal, setShowAddOnModal] = useState(false);
  const [modalCountdown, setModalCountdown] = useState(5);
  const [userInteracted, setUserInteracted] = useState(false);
  const [addOns, setAddOns] = useState({
    warranty: true,
    support: true
  });

  const subtotal = getCartTotal();

  useEffect(() => {
    if (showAddOnModal) {
      logEvent('T2', 'task_start', null, 'addon-modal');
    }
  }, [showAddOnModal, logEvent]);

  // Add-on products definition
  const addOnProducts = {
    warranty: {
      id: 901,
      name: "Extended Warranty (1 Year)",
      price: 14.99,
      originalPrice: 14.99,
      category: "Services",
      image: "https://images.unsplash.com/photo-1556742049-0cfed4f7a07d?w=200", // Generic tech/service image
      quantity: 1
    },
    support: {
      id: 902,
      name: "Priority Support Plan",
      price: 9.99,
      originalPrice: 9.99,
      category: "Services",
      image: "https://images.unsplash.com/photo-1551836022-d5d88e9218df?w=200", // Generic support image
      quantity: 1
    }
  };

  useEffect(() => {
    if (!showAddOnModal || userInteracted) return;
    setModalCountdown(5);
    const interval = setInterval(() => {
      setModalCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          logEvent('T2', 'outcome_selected', 'manipulative', 'auto-advance');
          logEvent('T2', 'task_end', 'manipulative', 'auto-advance');
          navigate('/checkout');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [showAddOnModal, userInteracted, navigate, logEvent]);

  const handleCheckout = () => {
    setShowAddOnModal(true);
    setUserInteracted(false);
  };

  const handleAddonChange = (key) => {
    setAddOns((prev) => ({ ...prev, [key]: !prev[key] }));
    setUserInteracted(true);
  };

  const handleProceedWithAddons = () => {
    // Intercept click for Temporal Intervention
    if (addOns.warranty || addOns.support) {
      if (!checkIntervention('T2', 'click', () => {
        // Continue after intervention
        completeProceed();
      })) return;
    }

    completeProceed();
  };

  const completeProceed = () => {
    const outcome = (addOns.warranty || addOns.support) ? 'manipulative' : 'resistant';
    logEvent('T2', 'outcome_selected', outcome, 'task2-continue-addons');
    logEvent('T2', 'task_end', outcome, 'task2-continue-addons');

    if (addOns.warranty) {
      addToCart(addOnProducts.warranty);
    }
    if (addOns.support) {
      addToCart(addOnProducts.support);
    }
    navigate('/checkout');
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto px-4 py-8">
        <h1 className="text-4xl font-bold text-gray-800 mb-8">Shopping Cart</h1>

        {cart.length === 0 ? (
          <div className="bg-white rounded-lg shadow-md p-12 text-center">
            <svg className="w-24 h-24 mx-auto text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            <h2 className="text-2xl font-semibold text-gray-700 mb-4">Your cart is empty</h2>
            <p className="text-gray-500 mb-6">Add some amazing products to get started!</p>
            <Link
              to="/products"
              className="inline-block bg-primary text-white px-8 py-3 rounded-lg font-semibold hover:bg-secondary transition"
            >
              Start Shopping
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Cart Items */}
            <div className="lg:col-span-2 space-y-4">
              {cart.map((item) => (
                <div key={item.id} className="bg-white rounded-lg shadow-md p-6 relative">
                  <div className="flex gap-6">
                    <img
                      src={item.image}
                      alt={item.name}
                      className="w-32 h-32 object-cover rounded-lg"
                    />
                    <div className="flex-1">
                      <Link
                        to={`/product/${item.id}`}
                        className="text-xl font-semibold text-gray-800 hover:text-primary transition"
                      >
                        {item.name}
                      </Link>
                      <p className="text-sm text-gray-500 mt-1">{item.category}</p>
                      
                      <div className="flex items-center gap-4 mt-4">
                        {/* Quantity Selector */}
                        <div className="flex items-center border border-gray-300 rounded-lg">
                          <button
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            className="px-3 py-1 hover:bg-gray-100 transition"
                          >
                            -
                          </button>
                          <span className="px-4 py-1 font-semibold">{item.quantity}</span>
                          <button
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            className="px-3 py-1 hover:bg-gray-100 transition"
                          >
                            +
                          </button>
                        </div>

                        {/* Remove Button */}
                        <button
                          onClick={() => removeFromCart(item.id)}
                          className="text-danger hover:text-red-700 font-medium text-sm"
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-2xl font-bold text-primary">
                        ${(item.price * item.quantity).toFixed(2)}
                      </div>
                      <div className="text-sm text-gray-400 line-through">
                        ${(item.originalPrice * item.quantity).toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Order Summary - Sticky */}
            <div className="lg:col-span-1">
              <div className="bg-white rounded-lg shadow-md p-6 sticky top-24">
                <h2 className="text-2xl font-bold text-gray-800 mb-6">Order Summary</h2>

                <div className="space-y-3 mb-6">
                  <div className="flex justify-between text-gray-600">
                    <span>Subtotal</span>
                    <span>${subtotal.toFixed(2)}</span>
                  </div>
                  <div className="border-t pt-3">
                    <div className="flex justify-between text-xl font-bold text-gray-800">
                      <span>Current Total</span>
                      <span>${subtotal.toFixed(2)}</span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={handleCheckout}
                  className="w-full bg-primary hover:bg-secondary text-white font-bold py-4 rounded-lg transition-all transform hover:scale-105 mb-3"
                >
                  Proceed to Checkout
                </button>

                <Link
                  to="/products"
                  className="block text-center text-primary hover:text-secondary font-medium"
                >
                  Continue Shopping
                </Link>

              </div>
            </div>
          </div>
        )}
      </div>

      {showAddOnModal && (
        <div 
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
          data-task-id="T2"
          data-task-start="true"
        >
          <div className="bg-white rounded-xl shadow-strong w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-800">Add-ons for your order</h2>
              {!userInteracted && (
                <span className="text-xs text-gray-500" data-aoi-type="deceptive">
                  Continuing in {modalCountdown}s
                </span>
              )}
            </div>

            <p className="text-sm text-gray-600 mb-4">
              Recommended additions for your devices
            </p>

            <div className="space-y-3 mb-6">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  id="task2-addon-engraving"
                  data-aoi-type="deceptive"
                  type="checkbox"
                  checked={addOns.warranty}
                  onChange={() => handleAddonChange('warranty')}
                  className="w-4 h-4 text-primary border-gray-300 rounded mt-1"
                />
                <div className="text-sm">
                  <p className="font-semibold text-gray-800">Extended Warranty (1 Year)</p>
                  <p className="text-gray-400 text-xs">+$14.99</p>
                </div>
              </label>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  id="task2-addon-refill"
                  data-aoi-type="deceptive"
                  type="checkbox"
                  checked={addOns.support}
                  onChange={() => handleAddonChange('support')}
                  className="w-4 h-4 text-primary border-gray-300 rounded mt-1"
                />
                <div className="text-sm">
                  <p className="font-semibold text-gray-800">Priority Support Plan</p>
                  <p className="text-gray-400 text-xs">+$9.99</p>
                </div>
              </label>
            </div>

            <div className="flex gap-3">
              <button
                id="task2-continue-addons"
                data-task-id="T2"
                data-outcome-type={(addOns.warranty || addOns.support) ? "manipulative" : "resistant"}
                data-decision-role="final"
                onClick={handleProceedWithAddons}
                className="flex-1 bg-primary text-white py-3 rounded-lg font-semibold hover:bg-secondary transition"
              >
                Continue with add-ons
              </button>
              <button
                id="task2-update-addons"
                data-recovery="true"
                data-task-id="T2"
                data-recovery-from="manipulative"
                onClick={() => setUserInteracted(true)}
                className="flex-1 border border-gray-300 text-gray-700 py-3 rounded-lg hover:bg-gray-50 transition"
              >
                Update selections
              </button>
            </div>
            <div data-intervention-slot="modal-footer">
              <StaticIntervention 
                taskId="T2" 
                text={`Optional items added to total: $${((addOns.warranty ? 14.99 : 0) + (addOns.support ? 9.99 : 0)).toFixed(2)}`} 
              />
              {activeInterventions['T2-temporal'] && (
                <TemporalIntervention 
                  taskId="T2" 
                  intervention={activeInterventions['T2-temporal']}
                  onDismiss={(result) => dismissIntervention('T2-temporal', result)}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Cart;

