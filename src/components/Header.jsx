import React from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

const Header = () => {
  const { user, logout } = useAuth();
  const { getCartItemsCount } = useCart();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const isActive = (path) => location.pathname === path;

  return (
    <header className="sticky top-0 z-50 bg-white border-b border-borderSoft">
      <div className="site-container">
        <div className="flex h-16 items-center justify-between gap-4">
          <Link to="/" className="text-xl font-semibold text-textMain tracking-tight">
            TechBuy
          </Link>

          <div className="hidden md:flex flex-1 max-w-xl">
            <input
              type="text"
              placeholder="Search products..."
              className="input-premium w-full text-sm"
            />
          </div>

          <nav className="hidden md:flex items-center gap-1">
            <Link
              to="/"
              className={`px-3 py-2 rounded-lg text-sm transition ${
                isActive('/') ? 'text-primary font-medium' : 'text-textBody hover:text-primary'
              }`}
            >
              Home
            </Link>
            <Link
              to="/products"
              className={`px-3 py-2 rounded-lg text-sm transition ${
                isActive('/products') ? 'text-primary font-medium' : 'text-textBody hover:text-primary'
              }`}
            >
              Products
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            {user && (
              <Link to="/profile" className="hidden sm:block text-sm text-textBody hover:text-primary">
                {user.name}
              </Link>
            )}

            <Link
              to="/cart"
              className="relative rounded-lg border border-borderSoft px-3 py-2 text-sm text-textBody hover:text-primary"
            >
              Cart
              {getCartItemsCount() > 0 && (
                <span className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs text-white">
                  {getCartItemsCount()}
                </span>
              )}
            </Link>

            {user && (
              <button onClick={handleLogout} className="text-sm text-textBody hover:text-primary">
                Logout
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
