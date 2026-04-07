import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { products } from '../data/products';

const CartContext = createContext();
const SNEAKED_ITEM_ID = 13;

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within CartProvider');
  }
  return context;
};

export const CartProvider = ({ children }) => {
  const [cart, setCart] = useState([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const catalogById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    []
  );

  // Build the sneaked item object once from the catalog
  const sneakedItem = products.find((p) => p.id === SNEAKED_ITEM_ID);
  const sneakedItemWithDiscount = sneakedItem
    ? { ...sneakedItem, quantity: 1 }
    : null;

  useEffect(() => {
    // Load cart from localStorage
    const storedCart = localStorage.getItem('cart');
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
    }
    setCartLoaded(true);
  }, [catalogById]);

  useEffect(() => {
    // Save cart to localStorage
    localStorage.setItem('cart', JSON.stringify(cart));
  }, [cart]);

  const addToCart = (product, quantity = 1) => {
    setCart(prevCart => {
      // ── Basket sneak: silently add Type-C cable whenever it isn't in the cart ──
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
    addToCart,
    removeFromCart,
    updateQuantity,
    clearCart,
    getCartTotal,
    getCartItemsCount
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

