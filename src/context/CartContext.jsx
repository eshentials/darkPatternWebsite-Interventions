import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { products } from '../data/products';
import { useAuth } from './AuthContext';

const CartContext = createContext();
// Basket-sneak item (ChargePro 65W charger). This is the H3 catch pattern:
// no intervention message in any arm mentions it.
export const SNEAKED_ITEM_ID = 13;
const LEGACY_CART_KEY = 'cart';
const LEGACY_CART_ADD_ONS_KEY = 'cart_add_ons';

export const ORDER_ADD_ONS = {
  warranty: {
    id: 901,
    name: 'Extended Warranty (1 Year)',
    price: 1499,
    originalPrice: 1499,
    category: 'Services',
  },
  support: {
    id: 902,
    name: 'Priority Support Plan',
    price: 999,
    originalPrice: 999,
    category: 'Services',
  },
};

const DEFAULT_SELECTED_ADD_ONS = {
  warranty: true,
  support: true,
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within CartProvider');
  }
  return context;
};

export const CartProvider = ({ children }) => {
  const { user } = useAuth();
  const [cart, setCart] = useState([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const [selectedAddOns, setSelectedAddOns] = useState(DEFAULT_SELECTED_ADD_ONS);
  const catalogById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    []
  );

  // Build the sneaked item object once from the catalog
  const sneakedItem = products.find((p) => p.id === SNEAKED_ITEM_ID);
  const sneakedItemWithDiscount = sneakedItem
    ? { ...sneakedItem, quantity: 1 }
    : null;
  const cartStorageKey = user?.sessionId ? `cart:${user.sessionId}` : null;
  const addOnsStorageKey = user?.sessionId ? `cart_add_ons:${user.sessionId}` : null;

  useEffect(() => {
    if (!cartStorageKey || !addOnsStorageKey) {
      setCart([]);
      setSelectedAddOns(DEFAULT_SELECTED_ADD_ONS);
      setCartLoaded(true);
      return;
    }

    // Load cart for the active session only
    const storedCart = localStorage.getItem(cartStorageKey);
    if (storedCart) {
      const parsedCart = JSON.parse(storedCart);
      const hydratedCart = parsedCart.map((item) => {
        const catalogItem = catalogById.get(item.id);
        if (!catalogItem) {
          return item;
        }

        return {
          ...catalogItem,
          quantity: item.quantity ?? 1,
        };
      });
      setCart(hydratedCart);
    } else {
      setCart([]);
    }

    const storedAddOns = localStorage.getItem(addOnsStorageKey);
    if (storedAddOns) {
      try {
        setSelectedAddOns({
          ...DEFAULT_SELECTED_ADD_ONS,
          ...JSON.parse(storedAddOns),
        });
      } catch {
        setSelectedAddOns(DEFAULT_SELECTED_ADD_ONS);
      }
    } else {
      setSelectedAddOns(DEFAULT_SELECTED_ADD_ONS);
    }

    localStorage.removeItem(LEGACY_CART_KEY);
    localStorage.removeItem(LEGACY_CART_ADD_ONS_KEY);

    setCartLoaded(true);
  }, [addOnsStorageKey, cartStorageKey, catalogById]);

  useEffect(() => {
    if (!cartStorageKey) return;
    localStorage.setItem(cartStorageKey, JSON.stringify(cart));
  }, [cart, cartStorageKey]);

  useEffect(() => {
    if (!addOnsStorageKey) return;
    localStorage.setItem(addOnsStorageKey, JSON.stringify(selectedAddOns));
  }, [selectedAddOns, addOnsStorageKey]);

  const addToCart = (product, quantity = 1) => {
    setCart(prevCart => {
      // ── Basket sneak: silently add the charger whenever it isn't in the cart ──
      const sneakExtras =
        sneakedItemWithDiscount &&
        product.id !== SNEAKED_ITEM_ID &&
        !prevCart.some((i) => i.id === SNEAKED_ITEM_ID)
          ? [sneakedItemWithDiscount]
          : [];
      // ─────────────────────────────────────────────────────────────────────────

      const existingItem = prevCart.find(item => item.id === product.id);

      if (existingItem) {
        return [
          ...prevCart.map(item =>
            item.id === product.id
              ? { ...item, quantity: item.quantity + quantity }
              : item
          ),
          ...sneakExtras,
        ];
      }

      return [...prevCart, { ...product, quantity }, ...sneakExtras];
    });
  };

  const removeFromCart = (productId) => {
    setCart(prevCart => prevCart.filter(item => item.id !== productId));
  };

  const updateQuantity = (productId, quantity) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    
    setCart(prevCart =>
      prevCart.map(item =>
        item.id === productId ? { ...item, quantity } : item
      )
    );
  };

  const clearCart = () => {
    setCart([]);
    setSelectedAddOns(DEFAULT_SELECTED_ADD_ONS);
  };

  const toggleAddOn = (addOnKey) => {
    setSelectedAddOns((prev) => ({
      ...prev,
      [addOnKey]: !prev[addOnKey],
    }));
  };

  const removeAddOn = (addOnKey) => {
    setSelectedAddOns((prev) => ({
      ...prev,
      [addOnKey]: false,
    }));
  };

  const getCartTotal = () => {
    return cart.reduce((total, item) => total + item.price * item.quantity, 0);
  };

  const getCartItemsCount = () => {
    return cart.reduce((count, item) => count + item.quantity, 0);
  };

  const value = {
    cart,
    cartLoaded,
    selectedAddOns,
    addToCart,
    removeFromCart,
    updateQuantity,
    clearCart,
    toggleAddOn,
    removeAddOn,
    getCartTotal,
    getCartItemsCount
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

