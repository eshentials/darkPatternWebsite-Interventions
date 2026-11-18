import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { SNEAKED_ITEM_ID, useCart } from '../context/CartContext';
import { useLogger } from '../context/LoggingContext';
import { useIntervention } from '../context/InterventionContext';
import { products, getCategories } from '../data/products';
import { getProductPatterns, meetsTask1Criteria } from '../data/interventionConfig';
import tasksData from '../data/tasks.json';
import TaskSelfReportModal from './TaskSelfReportModal';
import TaskReminder from './TaskReminder';

const MEMBERSHIP_PRODUCT_ID = 903;
const THRESHOLD_ITEM_ID = 904;

const DEFAULT_TASK_STATES = { t1: 'idle', t2: 'idle', t3: 'idle' };

const Header = () => {
  const { user, logout, setUserSession, membershipStatus } = useAuth();
  const { cart, selectedAddOns, getCartItemsCount } = useCart();
  const { logEvent } = useLogger();
  const { wasPriceBreakdownOpened } = useIntervention();
  const [selfReportOpen, setSelfReportOpen] = useState(false);
  const navigate = useNavigate();

  // Modal / menu state
  const [showLogin, setShowLogin] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [loginForm, setLoginForm] = useState({
    key: '',
    password: '',
  });

  // Task state: each task is 'idle' | 'running' | 'done'
  const [taskStates, setTaskStates] = useState(DEFAULT_TASK_STATES);
  const [activeModal, setActiveModal] = useState(null); // null | 'task1' | 'task2' | 'task3'
  const [taskSubmitting, setTaskSubmitting] = useState(false);
  const [taskFormPopup, setTaskFormPopup] = useState(null);
  const [showLikertBanner, setShowLikertBanner] = useState(false);

  const TASK_CONFIG = {
    task1: { label: '1', data: tasksData.Task1, startCol: 'C1_T1_TIMESTAMP START', endCol: 'C1_T1_END TIMESTAMP', stateKey: 't1' },
    task2: { label: '2', data: tasksData.Task2, startCol: 'C1_T2_START TIMESTAMP',  endCol: 'C1_T2_END TIMESTAMP',   stateKey: 't2' },
    task3: { label: '3', data: tasksData.Task3, startCol: 'C1_T3_START TIMESTAMP',  endCol: 'C1_T3_END TIMESTAMP',   stateKey: 't3' },
  };
  const TASK_FORM_LINKS = {
    task1: 'https://forms.office.com/Pages/ResponsePage.aspx?id=M4x5RUMbAUy_PtjWVdM4nHZQ00yytJ1Lk-Pv6HilT79UOEJVUlVZREVQSkk4TExBMVZZSzNMNk8wWi4u',
    task2: 'https://forms.office.com/r/SiKNEgRZCU',
    task3: 'https://forms.office.com/r/0VaMhaLgtv',
  };
  /** Shown after Task 3 completion, in addition to the main Task 3 form link. */
  const TASK3_LIKERT_FORM_URL =
    'https://forms.office.com/pages/responsepage.aspx?id=M4x5RUMbAUy_PtjWVdM4nHZQ00yytJ1Lk-Pv6HilT79UQVZSTjJRUkZVSEE1MzBON05SVllYQVBGWC4u&route=shorturl';

  const hasLoggedInUser = Boolean(user && user.key !== undefined && user.key !== null);
  const taskSessionKey =
    hasLoggedInUser && user?.sessionId ? `task-states:${user.sessionId}` : null;

  useEffect(() => {
    if (!taskSessionKey) {
      setTaskStates(DEFAULT_TASK_STATES);
      setActiveModal(null);
      setShowLikertBanner(false);
      return;
    }

    const storedTaskStates = localStorage.getItem(taskSessionKey);
    if (!storedTaskStates) {
      setTaskStates(DEFAULT_TASK_STATES);
      return;
    }

    try {
      setTaskStates({
        ...DEFAULT_TASK_STATES,
        ...JSON.parse(storedTaskStates),
      });
    } catch {
      setTaskStates(DEFAULT_TASK_STATES);
    }
  }, [taskSessionKey]);

  useEffect(() => {
    if (!taskSessionKey) return;
    localStorage.setItem(taskSessionKey, JSON.stringify(taskStates));
  }, [taskSessionKey, taskStates]);

  // Which task button is currently active in the navbar
  const activeTaskButton = (() => {
    if (taskStates.t1 === 'idle')    return 'start1';
    if (taskStates.t1 === 'running') return 'end1';
    if (taskStates.t2 === 'idle')    return 'start2';
    if (taskStates.t2 === 'running') return 'end2';
    if (taskStates.t3 === 'idle')    return 'start3';
    if (taskStates.t3 === 'running') return 'end3';
    return 'done';
  })();

  const updateDbField = async (column, value) => {
    if (!user || user.key === undefined || user.key === null) return;
    await fetch('/api/update-db-field', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: user.key, column, value }),
    });
  };

  /**
   * State of the participant's final choice when they click "End Task N".
   * The master exposure dataset (study/analysis) scores resistance from these.
   */
  const buildTaskSnapshot = (taskKey) => {
    const cartIds = cart.map((item) => item.id);
    if (taskKey === 'task1') {
      const laptops = cart.filter((item) => item.category === 'Laptops');
      const finalProduct = laptops[laptops.length - 1] ?? null;
      return {
        cart_product_ids: cartIds,
        task_products_in_cart: laptops.map((item) => item.id),
        final_product_id: finalProduct?.id ?? null,
        final_product_dp_rating: finalProduct?.darkPatternRating ?? null,
        final_product_patterns: finalProduct ? getProductPatterns(finalProduct) : [],
        final_product_meets_criteria: finalProduct ? meetsTask1Criteria(finalProduct) : false,
      };
    }
    if (taskKey === 'task2') {
      return {
        cart_product_ids: cartIds,
        addons_selected: Object.keys(selectedAddOns).filter((key) => selectedAddOns[key]),
        sneaked_item_in_cart: cartIds.includes(SNEAKED_ITEM_ID),
        threshold_item_in_cart: cartIds.includes(THRESHOLD_ITEM_ID),
        membership_upsell_in_cart: cartIds.includes(MEMBERSHIP_PRODUCT_ID),
        price_breakdown_opened: wasPriceBreakdownOpened('T2'),
      };
    }
    return { membership_status: membershipStatus };
  };

  const handleStartTask = async (taskKey) => {
    if (!hasLoggedInUser) return;
    const cfg = TASK_CONFIG[taskKey];
    logEvent('TASK', 'task_marker', 'start', taskKey, { header_task: Number(cfg.label) });
    setTaskSubmitting(true);
    await updateDbField(cfg.startCol, new Date().toISOString());
    setTaskStates((prev) => ({ ...prev, [cfg.stateKey]: 'running' }));
    setActiveModal(null);
    setTaskSubmitting(false);
  };

  const handleEndTask = async (taskKey, extra = {}) => {
    if (!hasLoggedInUser) return;
    const cfg = TASK_CONFIG[taskKey];
    logEvent('TASK', 'task_marker', 'end', taskKey, {
      header_task: Number(cfg.label),
      snapshot: buildTaskSnapshot(taskKey),
      ...extra,
    });
    await updateDbField(cfg.endCol, new Date().toISOString());
    setTaskStates((prev) => ({ ...prev, [cfg.stateKey]: 'done' }));
    const formUrl = TASK_FORM_LINKS[taskKey];
    if (formUrl) {
      window.open(formUrl, '_blank', 'noopener,noreferrer');
      setTaskFormPopup({
        taskLabel: cfg.label,
        url: formUrl,
      });
    }
    if (taskKey === 'task3') {
      window.open(TASK3_LIKERT_FORM_URL, '_blank', 'noopener,noreferrer');
      setShowLikertBanner(true);
    }
  };

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCategory, setSearchCategory] = useState('All');
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchRef = useRef(null);
  const forcedSearchCategory = 'Laptops';
  const allCategories = ['All', ...getCategories()];

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setShowSuggestions(false);
        setShowCategoryDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleSearchInput = (value) => {
    setSearchQuery(value);
    if (value.trim().length < 1) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    setSuggestions([forcedSearchCategory]);
    setShowSuggestions(true);
  };

  const handleSearch = (e) => {
    e?.preventDefault();
    setShowSuggestions(false);
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    params.set('category', forcedSearchCategory);
    navigate(`/products${params.toString() ? '?' + params.toString() : ''}`);
  };

  const handleSuggestionClick = (category) => {
    setShowSuggestions(false);
    setSearchQuery('');
    navigate(`/products?category=${encodeURIComponent(category)}`);
  };

  const handleCategorySelect = (cat) => {
    setSearchCategory(cat);
    setShowCategoryDropdown(false);
    if (searchQuery.trim()) {
      setSuggestions([forcedSearchCategory]);
      setShowSuggestions(true);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const resetLoginForm = () => {
    setLoginForm({
      key: '',
      password: '',
    });
    setFormError('');
  };

  const openLogin = () => {
    resetLoginForm();
    setShowLogin(true);
  };

  const closeLogin = () => {
    setShowLogin(false);
    setSubmitting(false);
    setFormError('');
  };

  const handleFieldChange = (field, value) => {
    setLoginForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setFormError('');

    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: loginForm.key,
          password: loginForm.password,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to sign in');
      }

      setUserSession(data.user);
      closeLogin();
      navigate('/');
    } catch (error) {
      setFormError(error.message);
      setSubmitting(false);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-50 bg-white border-b border-borderSoft">
        <div className="site-container">
          <div className="flex h-16 items-center gap-3">
            {/* Logo */}
            <Link to="/" className="text-xl font-semibold text-textMain tracking-tight shrink-0">
              TechBuy
            </Link>

            {/* Amazon-style search bar */}
            <form
              ref={searchRef}
              onSubmit={handleSearch}
              className="relative flex flex-1 max-w-2xl h-10"
            >
              {/* Category dropdown trigger */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCategoryDropdown((p) => !p)}
                  className="h-full flex items-center gap-1.5 px-3 bg-gray-100 border border-r-0 border-borderSoft rounded-l-lg text-sm font-medium text-textMain hover:bg-gray-200 transition whitespace-nowrap"
                >
                  <span className="max-w-[90px] truncate">{searchCategory}</span>
                  <svg className="w-3.5 h-3.5 text-textMuted shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {showCategoryDropdown && (
                  <div className="absolute left-0 top-full mt-1 w-44 bg-white border border-borderSoft rounded-lg shadow-lg py-1 z-50">
                    {allCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => handleCategorySelect(cat)}
                        className={`w-full text-left px-3 py-2 text-sm transition ${
                          searchCategory === cat
                            ? 'bg-accentLight text-primary font-medium'
                            : 'text-textBody hover:bg-bgAlt hover:text-textMain'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Text input */}
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchInput(e.target.value)}
                onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
                placeholder="Search TechBuy..."
                className="flex-1 h-full px-3 text-sm border-y border-borderSoft bg-white text-textMain placeholder-textMuted focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              />

              {/* Search button */}
              <button
                type="submit"
                className="h-full px-4 bg-primary hover:bg-primaryHover text-white rounded-r-lg transition flex items-center gap-1.5 shrink-0"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <span className="hidden sm:inline text-sm font-medium">Search</span>
              </button>

              {/* Suggestions dropdown — category level only */}
              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute left-0 top-full mt-1 w-full bg-white border border-borderSoft rounded-lg shadow-lg z-50 overflow-hidden">
                  {suggestions.map((cat) => {
                    const count = products.filter((p) => p.category === cat).length;
                    const parts = cat.split(new RegExp(`(${searchQuery})`, 'i'));
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => handleSuggestionClick(cat)}
                        className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-bgAlt text-left transition"
                      >
                        <svg className="w-4 h-4 text-textMuted shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                        <span className="flex-1 text-sm text-textMain">
                          {parts.map((part, i) =>
                            part.toLowerCase() === searchQuery.toLowerCase()
                              ? <strong key={i}>{part}</strong>
                              : part
                          )}
                        </span>
                        <span className="text-xs text-textMuted shrink-0">
                          {count} {count === 1 ? 'item' : 'items'}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="submit"
                    className="w-full px-4 py-2.5 text-sm text-primary hover:bg-accentLight font-medium border-t border-borderSoft text-left transition flex items-center gap-2"
                  >
                    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    Search all results for &ldquo;{searchQuery}&rdquo;
                  </button>
                </div>
              )}
            </form>

            {/* Right nav */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Reminder of the running task's instructions */}
              {(() => {
                const runningKey = Object.keys(TASK_CONFIG).find((k) => taskStates[TASK_CONFIG[k].stateKey] === 'running');
                return <TaskReminder taskKey={runningKey} task={runningKey ? TASK_CONFIG[runningKey].data : null} />;
              })()}
              {/* Sequential task buttons */}
              {hasLoggedInUser && activeTaskButton === 'start1' && (
                <button type="button" onClick={() => setActiveModal('task1')}
                  className="px-3 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition shrink-0">
                  Start Task 1
                </button>
              )}
              {hasLoggedInUser && activeTaskButton === 'end1' && (
                <button type="button" onClick={() => setSelfReportOpen(true)}
                  className="px-3 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition shrink-0">
                  End Task 1
                </button>
              )}
              {hasLoggedInUser && activeTaskButton === 'start2' && (
                <button type="button" onClick={() => setActiveModal('task2')}
                  className="px-3 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition shrink-0">
                  Start Task 2
                </button>
              )}
              {hasLoggedInUser && activeTaskButton === 'end2' && (
                <button type="button" onClick={() => handleEndTask('task2')}
                  className="px-3 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition shrink-0">
                  End Task 2
                </button>
              )}
              {hasLoggedInUser && activeTaskButton === 'start3' && (
                <button type="button" onClick={() => setActiveModal('task3')}
                  className="px-3 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition shrink-0">
                  Start Task 3
                </button>
              )}
              {hasLoggedInUser && activeTaskButton === 'end3' && (
                <button type="button" onClick={() => handleEndTask('task3')}
                  className="px-3 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition shrink-0">
                  End Task 3
                </button>
              )}

              {!hasLoggedInUser && (
                <button
                  type="button"
                  onClick={openLogin}
                  className="hidden md:block px-3 py-2 rounded-lg text-sm text-textBody hover:text-primary transition"
                >
                  Login
                </button>
              )}

              <Link
                to="/cart"
                className="relative rounded-lg border border-borderSoft px-3 py-2 text-sm text-textBody hover:text-primary transition"
              >
                Cart
                {getCartItemsCount() > 0 && (
                  <span className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs text-white">
                    {getCartItemsCount()}
                  </span>
                )}
              </Link>

              {hasLoggedInUser && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowUserMenu((prev) => !prev)}
                    className="rounded-lg border border-borderSoft px-3 py-2 text-sm text-textBody hover:text-primary transition"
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

              {!hasLoggedInUser && (
                <button
                  type="button"
                  onClick={openLogin}
                  className="md:hidden text-sm text-textBody hover:text-primary"
                >
                  Login
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {hasLoggedInUser && activeModal && TASK_CONFIG[activeModal] && (
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <h2 className="text-xl font-semibold text-textMain">
                {TASK_CONFIG[activeModal].data.title}
              </h2>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-textMuted hover:text-textMain text-xl leading-none"
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <ul className="space-y-3 mb-6">
              {TASK_CONFIG[activeModal].data.instructions.map((step, idx) => (
                <li key={idx} className="flex items-start gap-3 text-sm text-textBody">
                  <span className="flex-shrink-0 flex items-center justify-center w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-semibold text-xs">
                    {idx + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ul>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => handleStartTask(activeModal)}
                disabled={taskSubmitting}
                className="px-5 py-2.5 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 transition"
              >
                {taskSubmitting ? 'Starting…' : 'Start Task'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showLogin && (
        <div className="fixed inset-0 z-[70] bg-white/80 flex items-center justify-center p-4">
          <div className="card-premium w-full max-w-xl p-6">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-textMain">Login</h2>
                <p className="text-sm text-textBody mt-1">
                  Sign in with your assigned user key and password.
                </p>
              </div>
              <button
                type="button"
                onClick={closeLogin}
                className="text-textMuted hover:text-primary text-lg leading-none"
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-textMain mb-1">User Key</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={loginForm.key}
                    onChange={(e) => handleFieldChange('key', e.target.value)}
                    className="input-premium w-full text-sm"
                    placeholder="Enter your user key"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-textMain mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={loginForm.password}
                    onChange={(e) => handleFieldChange('password', e.target.value)}
                    className="input-premium w-full text-sm"
                    placeholder="Enter your password"
                  />
                </div>
              </div>

              {formError && <p className="text-sm text-error">{formError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" className="btn-secondary" onClick={closeLogin}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={submitting}>
                  {submitting ? 'Signing in...' : 'Login'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selfReportOpen && (
        <TaskSelfReportModal
          onAnswer={(answer) => {
            setSelfReportOpen(false);
            handleEndTask('task1', { self_report_meets_criteria: answer });
          }}
          onCancel={() => setSelfReportOpen(false)}
        />
      )}

      {taskFormPopup && (
        <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
            <div className="mb-4">
              <h2 className="text-xl font-semibold text-textMain">
                Task {taskFormPopup.taskLabel} Completed
              </h2>
              <p className="text-sm text-textBody mt-2">
                The follow-up form for this task has been opened in a new tab. If it did not open, use the button below.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <a
                href={taskFormPopup.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-2.5 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition text-center"
              >
                Open Task {taskFormPopup.taskLabel} Form
              </a>
              {taskFormPopup.taskLabel === '3' && (
                <a
                  href={TASK3_LIKERT_FORM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-2.5 rounded-lg text-sm font-medium text-white bg-textMain hover:opacity-90 transition text-center"
                >
                  Open Likert questionnaire
                </a>
              )}
              <button
                type="button"
                onClick={() => setTaskFormPopup(null)}
                className="px-5 py-2.5 rounded-lg text-sm font-medium border border-borderSoft text-textBody hover:bg-bgAlt transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showLikertBanner && (
        <div
          role="region"
          aria-label="Likert questionnaire"
          className="fixed bottom-0 left-0 right-0 z-[90] border-t border-borderSoft bg-white shadow-[0_-4px_24px_rgba(0,0,0,0.12)] px-4 py-4"
        >
          <div className="site-container flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-textMain">Likert questionnaire</p>
              <p className="text-sm text-textBody mt-1">
                Please complete the short Likert-scale questionnaire. It should have opened in a new tab; if not, use the button.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={TASK3_LIKERT_FORM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary hover:bg-primaryHover transition"
              >
                Open questionnaire
              </a>
              <button
                type="button"
                onClick={() => setShowLikertBanner(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium border border-borderSoft text-textBody hover:bg-bgAlt transition"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Header;
