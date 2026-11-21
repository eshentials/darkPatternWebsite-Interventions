// Same fees as the cart's price breakdown (audit B17: the confirmation page
// used ₹9.99 shipping + ₹2.50 handling while the cart used ₹30 + ₹1.99).
export const SHIPPING_FEE = 30;
export const PLATFORM_FEE = 1.99;
export const FREE_SHIPPING_ITEM_ID = 904; // the threshold add-on that unlocks free shipping
export const orderFees = (cart) => ({
  shipping: cart.some((item) => item.id === FREE_SHIPPING_ITEM_ID) ? 0 : SHIPPING_FEE,
  platform: PLATFORM_FEE,
});
