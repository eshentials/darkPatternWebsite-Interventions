import React, { useState } from 'react';

const PriceBreakdown = ({
  basePrice,
  discount,
  priceAfterDiscount,
  shippingCharges,
  platformFees,
  addOns = [],
  onRemoveAddOn,
  onInspect,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [dropDownActivated, setDropDownActivated] = useState(false);
  const addOnTotal = addOns.reduce((total, addOn) => total + addOn.price, 0);

  const totalAmount = priceAfterDiscount + shippingCharges + platformFees + addOnTotal;

  const handleArrowClick = () => {
    setIsExpanded((prev) => {
      const next = !prev;
      if (next && !dropDownActivated) {
        setDropDownActivated(true);
        onInspect?.();
      }
      return next;
    });
  };

  return (
    <div className="space-y-4 mb-6">
      <div className="p-1">
        <div
          className="flex items-center justify-between"
          data-aoi-id="dp-hidden-fees-total"
          data-pattern-type="hidden_fees"
        >
          <div className="flex items-center gap-2">
            <span className="text-textMain text-xl font-semibold">Current Total</span>
            <button
              type="button"
              onClick={handleArrowClick}
              aria-label="Toggle price breakdown"
              className="text-textMuted text-[20px] leading-none opacity-90 hover:opacity-100 transition-opacity"
            >
              +
            </button>
          </div>
          <span className="text-textMain text-xl font-semibold">₹{totalAmount.toFixed(2)}</span>
        </div>

        {isExpanded && (
          <div className="mt-3 space-y-2 text-sm text-textBody">
            <div className="flex justify-between">
              <span>Base Price</span>
              <span>₹{basePrice.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>Discount</span>
              <span>-₹{discount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>Price After Discount</span>
              <span>₹{priceAfterDiscount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between" data-aoi-id="dp-hidden-fees-shipping" data-pattern-type="hidden_fees">
              <span>Shipping Charges</span>
              <span>₹{shippingCharges.toFixed(2)}</span>
            </div>
            <div className="flex justify-between" data-aoi-id="dp-hidden-fees-platform" data-pattern-type="hidden_fees">
              <span>Platform Fees</span>
              <span>₹{platformFees.toFixed(2)}</span>
            </div>
            {addOns.map((addOn) => (
              <div
                key={addOn.key}
                className="flex items-center justify-between gap-3"
                data-aoi-id={`dp-preselected-addon-${addOn.key}`}
                data-pattern-type="preselected_addon"
              >
                <span>{addOn.name}</span>
                <div className="flex items-center gap-3">
                  <span>₹{addOn.price.toFixed(2)}</span>
                  {onRemoveAddOn && (
                    <button
                      type="button"
                      onClick={() => onRemoveAddOn(addOn.key)}
                      className="text-xs text-primary hover:text-primaryHover underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <p className="sr-only">
        dropDownActivated: {dropDownActivated ? 'true' : 'false'}
      </p>
    </div>
  );
};

export default PriceBreakdown;
