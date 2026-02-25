import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

const Header = () => {
  const { user, logout, setUserSession } = useAuth();
  const { getCartItemsCount } = useCart();
  const navigate = useNavigate();
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [showCategoryMenu, setShowCategoryMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formState, setFormState] = useState({
    Password: '',
    Age: '',
    Gender: '',
    Role: '',
    'PPG Base': '',
    'Pupil Baseline': '',
  });

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const resetForm = () => {
    setFormState({
      Password: '',
      Age: '',
      Gender: '',
      Role: '',
      'PPG Base': '',
      'Pupil Baseline': '',
    });
    setFormError('');
  };

  const openCreateUser = () => {
    resetForm();
    setShowCreateUser(true);
  };

  const closeCreateUser = () => {
    setShowCreateUser(false);
    setSubmitting(false);
    setFormError('');
  };

  const handleFieldChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  const handleCreateUser = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setFormError('');

    try {
      const response = await fetch('/api/create-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formState),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to create user');
      }

      const key = data.key;
      const createdUser = {
        id: `user-${key}`,
        email: `user${key}@techbuy.local`,
        name: `User ${key}`,
        role: formState.Role,
        key,
        joinedDate: new Date().toISOString(),
      };
      setUserSession(createdUser);
      closeCreateUser();
      navigate('/');
    } catch (error) {
      setFormError(error.message);
      setSubmitting(false);
    }
  };

  const hasCreatedUser = Boolean(user && user.key !== undefined && user.key !== null);
  const categories = ['Laptops', 'Audio', 'Gaming', 'Accessories', 'Photography', 'Smart Home'];

  return (
    <>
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
              {!hasCreatedUser && (
                <button
                  type="button"
                  onClick={openCreateUser}
                  className="px-3 py-2 rounded-lg text-sm text-textBody hover:text-primary transition"
                >
                  Create User
                </button>
              )}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowCategoryMenu((prev) => !prev)}
                  className="px-3 py-2 rounded-lg text-sm text-textBody hover:text-primary transition"
                >
                  Categories
                </button>
                {showCategoryMenu && (
                  <div className="absolute left-0 mt-2 w-52 rounded-lg border border-borderSoft bg-white shadow-soft py-1 z-50">
                    {categories.map((category) => (
                      <Link
                        key={category}
                        to={`/products?category=${encodeURIComponent(category)}`}
                        onClick={() => setShowCategoryMenu(false)}
                        className="block px-3 py-2 text-sm text-textBody hover:bg-bgAlt hover:text-primary"
                      >
                        {category}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </nav>

            <div className="flex items-center gap-3">
              {!hasCreatedUser && (
                <button
                  type="button"
                  onClick={openCreateUser}
                  className="md:hidden text-sm text-textBody hover:text-primary"
                >
                  Create User
                </button>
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

              {hasCreatedUser && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowUserMenu((prev) => !prev)}
                    className="rounded-lg border border-borderSoft px-3 py-2 text-sm text-textBody hover:text-primary"
                  >
                    User
                  </button>

                  {showUserMenu && (
                    <div className="absolute right-0 mt-2 w-48 rounded-lg border border-borderSoft bg-white shadow-soft py-1 z-50">
                      <Link
                        to="/profile"
                        onClick={() => setShowUserMenu(false)}
                        className="block px-3 py-2 text-sm text-textBody hover:bg-bgAlt hover:text-primary"
                      >
                        Account Information
                      </Link>
                      <Link
                        to="/settings"
                        onClick={() => setShowUserMenu(false)}
                        className="block px-3 py-2 text-sm text-textBody hover:bg-bgAlt hover:text-primary"
                      >
                        Settings
                      </Link>
                      <Link
                        to="/privacy-settings"
                        onClick={() => setShowUserMenu(false)}
                        className="block px-3 py-2 text-sm text-textBody hover:bg-bgAlt hover:text-primary"
                      >
                        Security and Privacy
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setShowUserMenu(false);
                          handleLogout();
                        }}
                        className="w-full text-left px-3 py-2 text-sm text-textBody hover:bg-bgAlt hover:text-primary"
                      >
                        Logout
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {showCreateUser && (
        <div className="fixed inset-0 z-[70] bg-white/80 flex items-center justify-center p-4">
          <div className="card-premium w-full max-w-xl p-6">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-textMain">Create User</h2>
                <p className="text-sm text-textBody mt-1">
                  This form follows the `User.json` schema and writes to `users.csv` and `database.csv`.
                </p>
              </div>
              <button
                type="button"
                onClick={closeCreateUser}
                className="text-textMuted hover:text-primary text-lg leading-none"
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-textMain mb-1">Key (auto-generated)</label>
                <input value="Auto" disabled className="input-premium w-full text-sm" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-textMain mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={formState.Password}
                    onChange={(e) => handleFieldChange('Password', e.target.value)}
                    className="input-premium w-full text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-textMain mb-1">Age</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={formState.Age}
                    onChange={(e) => handleFieldChange('Age', e.target.value)}
                    className="input-premium w-full text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-textMain mb-1">Gender</label>
                  <input
                    type="text"
                    required
                    value={formState.Gender}
                    onChange={(e) => handleFieldChange('Gender', e.target.value)}
                    className="input-premium w-full text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-textMain mb-1">Role</label>
                  <input
                    type="text"
                    required
                    value={formState.Role}
                    onChange={(e) => handleFieldChange('Role', e.target.value)}
                    className="input-premium w-full text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-textMain mb-1">PPG Base</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={formState['PPG Base']}
                    onChange={(e) => handleFieldChange('PPG Base', e.target.value)}
                    className="input-premium w-full text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-textMain mb-1">Pupil Baseline</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={formState['Pupil Baseline']}
                    onChange={(e) => handleFieldChange('Pupil Baseline', e.target.value)}
                    className="input-premium w-full text-sm"
                  />
                </div>
              </div>

              {formError && <p className="text-sm text-error">{formError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" className="btn-secondary" onClick={closeCreateUser}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={submitting}>
                  {submitting ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default Header;
