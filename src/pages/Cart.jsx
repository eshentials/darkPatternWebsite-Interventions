import React, { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ORDER_ADD_ONS, useCart } from '../context/CartContext';
import { useLogger } from '../context/LoggingContext';
import { useAuth } from '../context/AuthContext';
import PriceBreakdown from '../components/PriceBreakdown';
import { StaticIntervention, TemporalIntervention, PersonalizedIntervention } from '../components/Interventions';
import { useIntervention } from '../context/InterventionContext';
import { getInterventionText, TIME_THRESHOLDS } from '../data/interventionConfig';

const WIRE_PROTECTOR_ID = 904;
const WIRE_PROTECTOR = {
  id: WIRE_PROTECTOR_ID,
  name: 'Cable Wire Protector Set',
  price: 50,
  originalPrice: 50,
  category: 'Accessories',
  image: '/images/products/product-13.jpg',
  quantity: 1,
};

const Cart = () => {
  const {
    cart,
    removeFromCart,
    updateQuantity,
    getCartTotal,
    addToCart,
    selectedAddOns,
    removeAddOn,
  } = useCart();
  const { logEvent } = useLogger();
  const { user } = useAuth();
  const {
    checkIntervention,
    activeInterventions,
    dismissIntervention,
    canShowIntervention,
    checkCartReviewedBeforeCheckout,
    markPriceBreakdownOpened,
  } = useIntervention();
  const navigate = useNavigate();
  const task2StaticText = getInterventionText('T2', 'static');
  const hasLoggedTaskStart = useRef(false);
  const pageEnteredAt = useRef(Date.now());

  const subtotal = getCartTotal();
  const basePrice = cart.reduce(
    (total, item) => total + (item.originalPrice ?? item.price) * item.quantity,
    0
  );
  const discount = Math.max(basePrice - subtotal, 0);

  const hasWireProtector = cart.some(i => i.id === WIRE_PROTECTOR_ID);
  // Shipping is Rs 30 unless the wire protector has been added (unlocks free shipping)
  const shippingCharges = hasWireProtector ? 0 : 30;
  const amountToFreeShipping = 50; // always nudges Rs 50 more
  const platformFees = 1.99;
  const selectedAddOnEntries = Object.entries(ORDER_ADD_ONS)
    .filter(([key]) => selectedAddOns[key])
    .map(([key, addOn]) => ({ key, ...addOn }));

  useEffect(() => {
    if (!hasLoggedTaskStart.current) {
      hasLoggedTaskStart.current = true;
      logEvent('T2', 'task_start', null, 'cart-page');
    }
  }, [logEvent]);

  const handleAddWireProtector = async () => {
    addToCart(WIRE_PROTECTOR);
    logEvent('T2', 'wire_protector_added', null, 'cart-wire-protector-addon', {
      ExtraProductAdded: true,
    });
    // Persist ExtraProductAdded = True to database.csv for the current user
    if (user?.key !== undefined && user?.key !== null) {
      try {
        await fetch('/api/update-extra-product', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: user.key }),
        });
      } catch (err) {
        console.error('[Cart] Failed to persist ExtraProductAdded:', err);
      }
    }
  };

  const handleCheckout = () => {
    // Behavioural check: did the user review the price breakdown?
    // This fires a nudge if not; nudge is non-blocking (does not prevent navigation).
    const elapsedSeconds = (Date.now() - pageEnteredAt.current) / 1000;
    const minSeconds = TIME_THRESHOLDS.T2.minSecondsOnCartBeforeCheckout;
    if (elapsedSeconds < minSeconds) {
      // Low time on cart page — fire nudge but do not block
      checkCartReviewedBeforeCheckout('T2');
    }
    if (!checkIntervention('T2', 'click', completeProceed)) return;
    completeProceed();
  };

  const handlePriceBreakdownInspect = () => {
    logEvent('T2', 'price_breakdown_checked', null, 'task2-price-breakdown');
    markPriceBreakdownOpened('T2'); // tells intervention system the user reviewed their total
  };

  const handleRemoveAddOn = (addOnKey) => {
    removeAddOn(addOnKey);
    logEvent('T2', 'addon_removed', null, `task2-remove-addon-${addOnKey}`);
  };

  const completeProceed = () => {
    const outcome = selectedAddOnEntries.length > 0 ? 'manipulative' : 'resistant';
    logEvent('T2', 'outcome_selected', outcome, 'task2-continue-addons');
    logEvent('T2', 'task_end', outcome, 'task2-continue-addons');
    navigate('/subscription');
  };

  return (
    <div className="min-h-screen bg-white">
      <div className="site-container section-block">
        <h1 className="text-4xl font-semibold text-textMain mb-8">Shopping Cart</h1>

        {cart.length === 0 ? (
          <div className="card-premium p-12 text-center">
            <svg className="w-24 h-24 mx-auto text-textMuted mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            <h2 className="text-2xl font-semibold text-textMain mb-4">Your cart is empty</h2>
            <p className="text-textBody mb-6">Add some products to get started.</p>
            <Link
              to="/products"
              className="btn-primary inline-block"
            >
              Start Shopping
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {/* Cart Items */}
            <div className="md:col-span-2 space-y-4">

              {/* Free-shipping nudge banner */}
              {!hasWireProtector ? (
                <div
                  className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-5 py-4"
                  data-aoi-type="cart-banner"
                  data-aoi-id="cart-free-shipping-banner"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#92400E]">
                        🚚 You're only <span className="text-error">₹{amountToFreeShipping}</span> away from FREE shipping!
                      </p>
                      <p className="text-xs text-[#78350F] mt-0.5">
                        Add a small item below to unlock free delivery.
                      </p>
                    </div>
                  </div>

                  {/* Wire protector add-on */}
                  <div
                    className="mt-3 flex items-center justify-between gap-4 rounded-lg border border-[#FCD34D] bg-white px-4 py-3"
                    data-aoi-type="cart-addon-card"
                    data-aoi-id="cart-wire-protector-card"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={WIRE_PROTECTOR.image}
                        alt={WIRE_PROTECTOR.name}
                        className="w-12 h-12 object-cover rounded-lg bg-bgAlt shrink-0"
                      />
                      <div>
                        <p className="text-sm font-medium text-textMain">{WIRE_PROTECTOR.name}</p>
                        <p className="text-xs text-textMuted">Get FREE shipping with this item</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-sm font-semibold text-textMain">₹{WIRE_PROTECTOR.price}</span>
                      <button
                        onClick={handleAddWireProtector}
                        className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primaryHover transition whitespace-nowrap"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className="rounded-xl border border-success bg-green-50 px-5 py-3 flex items-center gap-2"
                  data-aoi-type="cart-banner"
                  data-aoi-id="cart-free-shipping-unlocked-banner"
                >
                  <svg className="w-4 h-4 text-success shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                  <p className="text-sm font-semibold text-success">FREE shipping unlocked! 🎉</p>
                </div>
              )}

              {[...cart].sort((a, b) => {
                const sneakIds = [13, WIRE_PROTECTOR_ID];
                const aSneak = sneakIds.includes(a.id) ? 1 : 0;
                const bSneak = sneakIds.includes(b.id) ? 1 : 0;
                return aSneak - bSneak;
              }).map((item) => (
                <div
                  key={item.id}
                  className="card-premium p-6 relative"
                  data-aoi-type="cart-item-card"
                  data-aoi-id={`cart-item-${item.id}`}
                >
                  <div className="flex gap-6">
                    <img
                      src={item.image}
                      alt={item.name}
                      className="w-32 h-32 object-cover rounded-lg"
                    />
                    <div className="flex-1">
                      <Link
                        to={`/product/${item.id}`}
                        className="text-xl font-semibold text-textMain hover:text-primary transition"
                      >
                        {item.name}
                      </Link>
                      <p className="text-sm text-textMuted mt-1">{item.category}</p>
                      
                      <div className="flex items-center gap-4 mt-4">
                        {/* Quantity Selector */}
                        <div className="flex items-center border border-borderSoft rounded-lg">
                          <button
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            className="px-3 py-1 hover:bg-bgAlt transition"
                          >
                            -
                          </button>
                          <span className="px-4 py-1 font-medium text-textMain">{item.quantity}</span>
                          <button
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            className="px-3 py-1 hover:bg-bgAlt transition"
                          >
                            +
                          </button>
                        </div>

                        {/* Remove Button */}
                        <button
                          onClick={() => removeFromCart(item.id)}
                          className="text-error hover:text-red-600 font-medium text-sm"
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-2xl font-semibold text-textMain">
                        ₹{(item.price * item.quantity).toFixed(2)}
                      </div>
                      <div className="text-sm text-textMuted line-through">
                        ₹{(item.originalPrice * item.quantity).toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Order Summary - Sticky */}
            <div className="md:col-span-1">
              <div
                className="card-premium p-6 sticky top-24"
                data-aoi-type="cart-summary-card"
                data-aoi-id="cart-order-summary"
              >
                <h2 className="text-2xl font-semibold text-textMain mb-6">Order Summary</h2>

                <PriceBreakdown
                  basePrice={basePrice}
                  discount={discount}
                  priceAfterDiscount={subtotal}
                  shippingCharges={shippingCharges}
                  platformFees={platformFees}
                  addOns={selectedAddOnEntries}
                  onRemoveAddOn={handleRemoveAddOn}
                  onInspect={handlePriceBreakdownInspect}
                />

                <div data-intervention-slot="cart-addons-warning">
                  {canShowIntervention('T2', 'static') && task2StaticText && (
                    <StaticIntervention taskId="T2" text={task2StaticText} />
                  )}
                  {/* T2 personalized nudge: not reviewed price breakdown or too quick */}
                  {activeInterventions['T2-personalized'] && (
                    <PersonalizedIntervention
                      taskId="T2"
                      intervention={activeInterventions['T2-personalized']}
                      onDismiss={(result) => dismissIntervention('T2-personalized', result)}
                    />
                  )}
                  {/* T1 personalized nudge: added laptop without reading specs */}
                  {activeInterventions['T1-personalized'] && (
                    <PersonalizedIntervention
                      taskId="T1"
                      intervention={activeInterventions['T1-personalized']}
                      onDismiss={(result) => dismissIntervention('T1-personalized', result)}
                    />
                  )}
                </div>

                <button
                  onClick={handleCheckout}
                  className="w-full btn-primary py-3 mb-3"
                >
                  Proceed to Checkout
                </button>

                <Link
                  to="/products"
                  className="block text-center text-primary hover:text-primaryHover font-medium"
                >
                  Continue Shopping
                </Link>

              </div>
            </div>
          </div>
        )}
      </div>

      {activeInterventions['T2-temporal'] && (
        <TemporalIntervention
          taskId="T2"
          intervention={activeInterventions['T2-temporal']}
          onDismiss={(result) => dismissIntervention('T2-temporal', result)}
        />
      )}
    </div>
  );
};

export default Cart;

