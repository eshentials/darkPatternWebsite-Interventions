import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ORDER_ADD_ONS, useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { orderFees } from '../lib/fees';
import PriceBreakdown from '../components/PriceBreakdown';

/* ── Detect card network from number ── */
function detectNetwork(number) {
  const n = number.replace(/\s/g, '');
  if (/^4/.test(n))           return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(n)) return 'Mastercard';
  if (/^3[47]/.test(n))       return 'Amex';
  if (/^6/.test(n))           return 'RuPay';
  return 'Card';
}

/* ── Small network logo ── */
const NETWORK_LOGOS = {
  Visa:       'https://upload.wikimedia.org/wikipedia/commons/thumb/5/5e/Visa_Inc._logo.svg/200px-Visa_Inc._logo.svg.png',
  Mastercard: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/2a/Mastercard-logo.svg/200px-Mastercard-logo.svg.png',
  Amex:       'https://upload.wikimedia.org/wikipedia/commons/thumb/f/fa/American_Express_logo_%282018%29.svg/200px-American_Express_logo_%282018%29.svg.png',
  RuPay:      'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d1/RuPay.svg/200px-RuPay.svg.png',
};

const INDIAN_STATES = [
  'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh',
  'Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka',
  'Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram',
  'Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana',
  'Tripura','Uttar Pradesh','Uttarakhand','West Bengal',
  'Andaman and Nicobar Islands','Chandigarh','Dadra and Nagar Haveli and Daman and Diu',
  'Delhi','Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry',
];

const Checkout = () => {
  const { cart, cartLoaded, getCartTotal, selectedAddOns, removeAddOn } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    fullName: user?.name || '',
    email: user?.email || '',
    phone: '',
    // shipping
    country: 'India',
    shipFullName: '',
    mobile: '',
    pincode: '',
    flatHouse: '',
    areaStreet: '',
    landmark: '',
    city: '',
    state: '',
    defaultAddress: false,
    // payment
    cardNumber: '',
    nickname: '',
    cvv: '',
    expiryMonth: '01',
    expiryYear: String(new Date().getFullYear()),
  });

  const [savedAddress, setSavedAddress] = useState(null);
  const [savedCard,    setSavedCard]    = useState(null);

  const subtotal = getCartTotal();
  const selectedAddOnEntries = Object.entries(ORDER_ADD_ONS)
    .filter(([key]) => selectedAddOns[key])
    .map(([key, addOn]) => ({ key, ...addOn }));

  /* ── Redirect if cart empty after localStorage loads ── */
  useEffect(() => {
    if (!cartLoaded) return;
    if (cart.length === 0) navigate('/cart');
  }, [cartLoaded, cart.length, navigate]);

  if (!cartLoaded) return null;

  /* ── Handlers ── */
  const handleChange = (e) =>
    setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleCheckboxChange = (e) =>
    setFormData({ ...formData, [e.target.name]: e.target.checked });

  const handleSaveAddress = () => {
    if (!formData.shipFullName || !formData.mobile || !formData.flatHouse ||
        !formData.city || !formData.state || !formData.pincode) return;
    setSavedAddress({ ...formData });
  };

  const handleSaveCard = () => {
    if (!formData.cardNumber || !formData.cvv) return;
    const raw    = formData.cardNumber.replace(/\s/g, '');
    const last4  = raw.slice(-4);
    const network = detectNetwork(raw);
    setSavedCard({ ...formData, last4, network });
  };

  const handleConfirmOrder = () => {
    navigate('/final-confirmation');
  };

  const handleRemoveAddOn = (addOnKey) => {
    removeAddOn(addOnKey);
  };

  const sortedCart = [...cart].sort((a, b) => (a.id === 13 ? 1 : b.id === 13 ? -1 : 0));

  return (
    <div className="min-h-screen bg-gray-100">
      <div className="site-container section-block">
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

            {/* ── Left column: address + payment ── */}
            <div className="lg:col-span-2 space-y-6">

              {/* ── Shipping Address ── */}
              {savedAddress ? (
                <div
                  className="rounded-lg border border-gray-200 bg-white overflow-hidden shadow-sm"
                  data-aoi-type="checkout-address-card"
                  data-aoi-id="checkout-saved-address"
                >
                  <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
                    <span className="text-sm font-bold text-gray-800">Delivering to</span>
                  </div>
                  <div className="px-6 py-5 flex items-start gap-4">
                    <div className="mt-1 flex-shrink-0 w-4 h-4 rounded-full border-2 border-gray-400 flex items-center justify-center">
                      <div className="w-2 h-2 rounded-full bg-gray-700" />
                    </div>
                    <div className="text-sm text-gray-800 leading-relaxed flex-1">
                      <p className="font-bold">{savedAddress.shipFullName}</p>
                      <p>
                        {[savedAddress.flatHouse, savedAddress.areaStreet, savedAddress.landmark,
                          savedAddress.city, savedAddress.state.toUpperCase(), savedAddress.pincode, savedAddress.country]
                          .filter(Boolean).join(', ')}
                      </p>
                      <p>Phone number: {savedAddress.mobile}</p>
                      <p className="mt-1">
                        <button type="button" onClick={() => setSavedAddress(null)}
                          className="text-blue-600 hover:underline text-xs">
                          Edit address
                        </button>
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className="rounded-lg border border-gray-200 bg-white overflow-hidden shadow-sm"
                  data-aoi-type="checkout-address-card"
                  data-aoi-id="checkout-address-form"
                >
                  <div className="flex items-center justify-between px-6 py-3 border-b border-gray-200 bg-gray-50">
                    <span className="text-sm font-semibold text-gray-800">Add an address</span>
                    <button type="button" onClick={() => navigate('/cart')}
                      className="w-8 h-8 flex items-center justify-center border border-gray-300 rounded text-gray-500 hover:bg-gray-100 text-lg leading-none">
                      &times;
                    </button>
                  </div>
                  <div className="px-6 py-6 space-y-5">
                    <h2 className="text-2xl font-bold text-gray-900">Enter a new delivery address</h2>

                    <div>
                      <label className="block text-sm font-bold text-gray-800 mb-1">Country/Region</label>
                      <select name="country" value={formData.country} onChange={handleChange}
                        className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 bg-white">
                        <option>India</option><option>United States</option><option>United Kingdom</option>
                        <option>Australia</option><option>Canada</option><option>Singapore</option><option>UAE</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-800 mb-1">Full name (First and Last name)</label>
                      <input type="text" name="shipFullName" value={formData.shipFullName} onChange={handleChange}
                        className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400" />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-800 mb-1">Mobile number</label>
                      <input type="tel" name="mobile" value={formData.mobile} onChange={handleChange}
                        className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400" />
                      <p className="text-xs text-gray-500 mt-1">May be used to assist delivery</p>
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-800 mb-1">Pincode</label>
                      <input type="text" name="pincode" value={formData.pincode} onChange={handleChange}
                        maxLength={6} placeholder="6 digits [0-9] PIN code"
                        className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 placeholder-gray-400" />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-800 mb-1">Flat, House no., Building, Company, Apartment</label>
                      <input type="text" name="flatHouse" value={formData.flatHouse} onChange={handleChange}
                        className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400" />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-800 mb-1">Area, Street, Sector, Village</label>
                      <input type="text" name="areaStreet" value={formData.areaStreet} onChange={handleChange}
                        className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400" />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-800 mb-1">Landmark</label>
                      <input type="text" name="landmark" value={formData.landmark} onChange={handleChange}
                        placeholder="E.g. near apollo hospital"
                        className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 placeholder-gray-400" />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-bold text-gray-800 mb-1">Town/City</label>
                        <input type="text" name="city" value={formData.city} onChange={handleChange}
                          className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400" />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-gray-800 mb-1">State</label>
                        <select name="state" value={formData.state} onChange={handleChange}
                          className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 bg-white">
                          <option value="">Choose a state</option>
                          {INDIAN_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </div>
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" name="defaultAddress"
                        checked={formData.defaultAddress} onChange={handleCheckboxChange}
                        className="w-4 h-4 rounded border-gray-400" />
                      <span className="text-sm text-gray-800">Make this my default address</span>
                    </label>
                    <button type="button" onClick={handleSaveAddress}
                      className="px-5 py-2 rounded bg-yellow-400 hover:bg-yellow-500 text-sm font-semibold text-gray-900 transition">
                      Save this address
                    </button>
                  </div>
                </div>
              )}

              {/* ── Payment ── */}
              {savedCard ? (
                /* Saved card summary row */
                <div
                  className="rounded-lg border border-gray-200 bg-white overflow-hidden shadow-sm"
                  data-aoi-type="checkout-payment-card"
                  data-aoi-id="checkout-saved-card"
                >
                  <div className="px-6 py-4 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
                    <span className="text-sm font-bold text-gray-800">Payment method</span>
                  </div>
                  <div className="px-6 py-5">
                    <div className="flex items-center gap-4">
                      {/* Radio dot */}
                      <div className="flex-shrink-0 w-4 h-4 rounded-full border-2 border-gray-400 flex items-center justify-center">
                        <div className="w-2 h-2 rounded-full bg-gray-700" />
                      </div>

                      {/* Card label + logo */}
                      <div className="flex-1 flex items-center gap-2 text-sm text-gray-800">
                        <span>
                          <span className="font-bold">{savedCard.network} Card</span>
                          {' '}ending in <span className="font-bold">{savedCard.last4}</span>
                        </span>
                        {NETWORK_LOGOS[savedCard.network] && (
                          <img src={NETWORK_LOGOS[savedCard.network]} alt={savedCard.network}
                            className="h-6 object-contain" />
                        )}
                      </div>

                      {/* Nickname on the right */}
                      {savedCard.nickname && (
                        <span className="text-sm text-gray-600 flex-shrink-0">{savedCard.nickname}</span>
                      )}
                    </div>

                    <button type="button" onClick={() => setSavedCard(null)}
                      className="mt-3 text-blue-600 hover:underline text-xs ml-8">
                      Edit card
                    </button>
                  </div>
                </div>
              ) : (
                /* Card entry form */
                <div
                  className="rounded-lg border border-gray-200 bg-white overflow-hidden shadow-sm"
                  data-aoi-type="checkout-payment-card"
                  data-aoi-id="checkout-payment-form"
                >
                  <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50">
                    <h2 className="text-lg font-bold text-gray-900">Add a new credit or debit card</h2>
                    <button type="button" onClick={() => navigate('/cart')}
                      className="text-gray-400 hover:text-gray-600 text-2xl leading-none font-light">
                      &times;
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-200">
                    {/* Left: fields */}
                    <div className="px-6 py-6 space-y-5">
                      <div>
                        <label className="block text-sm font-bold text-gray-800 mb-1">Card number</label>
                        <input type="text" name="cardNumber" value={formData.cardNumber}
                          onChange={handleChange} maxLength={19}
                          className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400" />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-gray-800 mb-1">Nickname</label>
                        <input type="text" name="nickname" value={formData.nickname}
                          onChange={handleChange} placeholder="e.g. My Visa"
                          className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400" />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-gray-800 mb-1">CVV</label>
                        <input type="password" name="cvv" value={formData.cvv}
                          onChange={handleChange} placeholder="3 or 4 digits" maxLength={4}
                          className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400" />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-gray-800 mb-1">Expiry date</label>
                        <div className="flex gap-2">
                          <select name="expiryMonth" value={formData.expiryMonth} onChange={handleChange}
                            className="border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400">
                            {Array.from({ length: 12 }, (_, i) => {
                              const m = String(i + 1).padStart(2, '0');
                              return <option key={m} value={m}>{m}</option>;
                            })}
                          </select>
                          <select name="expiryYear" value={formData.expiryYear} onChange={handleChange}
                            className="border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400">
                            {Array.from({ length: 12 }, (_, i) => {
                              const y = String(new Date().getFullYear() + i);
                              return <option key={y} value={y}>{y}</option>;
                            })}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Right: guidance + logos */}
                    <div className="px-6 py-6 flex flex-col gap-5">
                      <p className="text-sm text-gray-600 leading-relaxed">
                        Please ensure that you enable your card for online payments from your bank's app.
                      </p>
                      <div className="grid grid-cols-4 gap-3 items-center">
                        <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/5/5e/Visa_Inc._logo.svg/200px-Visa_Inc._logo.svg.png"    alt="Visa"       className="h-7 object-contain" />
                        <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/2/2a/Mastercard-logo.svg/200px-Mastercard-logo.svg.png"   alt="Mastercard" className="h-7 object-contain" />
                        <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/f/fa/American_Express_logo_%282018%29.svg/200px-American_Express_logo_%282018%29.svg.png" alt="Amex" className="h-7 object-contain" />
                        <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/a/a6/Diners_Club_Logo3.svg/200px-Diners_Club_Logo3.svg.png" alt="Diners"    className="h-7 object-contain" />
                        <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/2/2a/Maestro_original_logo.svg/200px-Maestro_original_logo.svg.png" alt="Maestro" className="h-7 object-contain" />
                        <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/b/b7/BHIM_logo.svg/200px-BHIM_logo.svg.png" alt="BHIM"    className="h-7 object-contain" />
                        <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/d/d1/RuPay.svg/200px-RuPay.svg.png" alt="RuPay"           className="h-7 object-contain col-span-2" />
                      </div>
                    </div>
                  </div>

                  {/* Footer — Cancel + Continue (saves card, no navigation) */}
                  <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-200 bg-gray-50">
                    <button type="button" onClick={() => navigate('/cart')}
                      className="px-6 py-2 rounded-full border border-gray-400 text-sm font-medium text-gray-700 hover:bg-gray-100 transition">
                      Cancel
                    </button>
                    <button type="button" onClick={handleSaveCard}
                      className="px-6 py-2 rounded-full bg-yellow-400 hover:bg-yellow-500 text-sm font-semibold text-gray-900 transition">
                      Continue
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* ── Right column: Order Summary + Confirm Order ── */}
            <div className="lg:col-span-1">
              <div
                className="card-premium p-6 sticky top-24"
                data-aoi-type="checkout-summary-card"
                data-aoi-id="checkout-order-summary"
              >
                <h2 className="text-xl font-semibold text-textMain mb-4">Order Summary</h2>

                <div className="max-h-64 overflow-y-auto mb-4">
                  {sortedCart.map((item) => (
                    <div
                      key={item.id}
                      className="flex gap-3 mb-4 pb-4 border-b border-borderSoft"
                      data-aoi-type="checkout-item-card"
                      data-aoi-id={`checkout-item-${item.id}`}
                    >
                      <img src={item.image} alt={item.name}
                        className="w-16 h-16 object-cover rounded" />
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-textMain">{item.name}</p>
                        <p className="text-xs text-textMuted">Qty: {item.quantity}</p>
                        <p className="text-sm font-semibold text-textMain">
                          ₹{(item.price * item.quantity).toFixed(2)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                <PriceBreakdown
                  basePrice={subtotal}
                  discount={0}
                  priceAfterDiscount={subtotal}
                  shippingCharges={orderFees(cart).shipping}
                  platformFees={orderFees(cart).platform}
                  addOns={selectedAddOnEntries}
                  onRemoveAddOn={handleRemoveAddOn}
                />

                {/* ── Confirm Order ── */}
                <button
                  type="button"
                  onClick={handleConfirmOrder}
                  className="w-full py-3 rounded-full bg-yellow-400 hover:bg-yellow-500 text-sm font-bold text-gray-900 transition"
                >
                  Confirm Order
                </button>
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
};

export default Checkout;
