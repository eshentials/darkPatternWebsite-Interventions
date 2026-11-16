import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { products } from '../data/products';
import { useCart } from '../context/CartContext';
import { useLogger } from '../context/LoggingContext';
import { useIntervention } from '../context/InterventionContext';
import ProductCard from '../components/ProductCard';
import { PatternMarker, TacticPanel } from '../components/Interventions';
import { getProductPatterns, meetsTask1Criteria } from '../data/interventionConfig';

const StarRating = ({ rating, size = 'md' }) => {
  const full = Math.floor(rating);
  const half = rating % 1 >= 0.5;
  const empty = 5 - full - (half ? 1 : 0);
  const cls = size === 'sm' ? 'w-3.5 h-3.5' : 'w-5 h-5';

  return (
    <div className="flex items-center">
      {[...Array(full)].map((_, i) => (
        <svg key={`f${i}`} className={`${cls} text-warning`} fill="currentColor" viewBox="0 0 20 20">
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
        </svg>
      ))}
      {half && (
        <svg key="half" className={`${cls} text-warning`} fill="currentColor" viewBox="0 0 20 20">
          <defs>
            <linearGradient id="half-grad">
              <stop offset="50%" stopColor="currentColor" />
              <stop offset="50%" stopColor="#D1D5DB" />
            </linearGradient>
          </defs>
          <path fill="url(#half-grad)" d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
        </svg>
      )}
      {[...Array(empty)].map((_, i) => (
        <svg key={`e${i}`} className={`${cls} text-gray-300`} fill="currentColor" viewBox="0 0 20 20">
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
        </svg>
      ))}
    </div>
  );
};

const ProductDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const { logEvent, markDescriptionRead, markProductViewed: logMarkProductViewed } = useLogger();
  const { markProductViewed: interventionMarkProductViewed, checkAddWithoutRead } = useIntervention();
  const [quantity, setQuantity] = useState(1);
  const [addedToCart, setAddedToCart] = useState(false);
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const [urgencyTimer, setUrgencyTimer] = useState(59);

  const product = products.find(p => p.id === parseInt(id));

  // Fire once whenever a product page is mounted (including navigating between products)
  useEffect(() => {
    if (product) {
      logMarkProductViewed(product.id);
      interventionMarkProductViewed(product.id); // used by intervention system to detect read-before-add
    }
  }, [product?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!product) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="text-center">
          <h2 className="text-2xl font-semibold text-textMain mb-4">Product not found</h2>
          <Link to="/products" className="text-primary hover:underline">Back to products</Link>
        </div>
      </div>
    );
  }

  const isTaskProduct = product.category === 'Laptops';
  const productPatterns = isTaskProduct ? getProductPatterns(product) : [];
  const patternAttrs = (pattern, aoiId) =>
    productPatterns.includes(pattern) ? { 'data-aoi-id': aoiId, 'data-pattern-type': pattern } : {};
  const marker = (pattern) => (productPatterns.includes(pattern)
    ? <PatternMarker pattern={pattern} placement={`detail-${product.id}`} />
    : null);

  const logTaskAddToCart = () => {
    if (!isTaskProduct) return;
    logEvent('T1', 'add_to_cart', 'resistant', `product-${product.id}`, {
      dpRating: product.darkPatternRating,
      meetsCriteria: meetsTask1Criteria(product),
      productPatterns,
      readDetailFirst: true,
      product_id: product.id,
      source: 'product_detail',
    });
    // Details were read, so no "without reading" trigger; this delivers any
    // tactic on the page not yet shown (adaptive equal-dose fallback).
    checkAddWithoutRead('T1', null);
  };

  const handleAddToCart = () => {
    logTaskAddToCart();
    addToCart(product, quantity);
    setAddedToCart(true);
    setTimeout(() => setAddedToCart(false), 3000);
  };

  const handleBuyNow = () => {
    logTaskAddToCart();
    addToCart(product, quantity);
    navigate('/cart');
  };

  const handleDescriptionToggle = () => {
    const opening = !descriptionOpen;
    setDescriptionOpen(opening);
    if (opening) {
      markDescriptionRead(product.id);
    }
  };

  const relatedProducts = products
    .filter(p => p.category === product.category && p.id !== product.id)
    .slice(0, 4);

  const discount = Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100);
  const savings = (product.originalPrice - product.price).toLocaleString();
  const hasBestsellerBadge = product.darkPatternRating === 4;
  const hasChoiceBadge = product.darkPatternRating === 3;
  const showUrgencyTimer = product.darkPatternRating === 4;

  const inStock = product.stock > 0;
  const lowStock = product.stock > 0 && product.stock < 6;

  useEffect(() => {
    if (!showUrgencyTimer) return undefined;

    setUrgencyTimer(59);
    const interval = setInterval(() => {
      setUrgencyTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(interval);
  }, [showUrgencyTimer, product.id]);

  return (
    <div className="min-h-screen bg-white">
      <div className="site-container py-6">

        {/* Breadcrumb */}
        <nav className="text-xs text-textMuted mb-5 flex items-center gap-1.5 flex-wrap">
          <Link to="/" className="hover:text-primary hover:underline">Home</Link>
          <span>›</span>
          <Link
            to={`/products?category=${encodeURIComponent(product.category)}`}
            className="hover:text-primary hover:underline"
          >
            {product.category}
          </Link>
          <span>›</span>
          <span className="text-textBody truncate max-w-xs">{product.name}</span>
        </nav>

        {/* 3-column product layout */}
        <div className="flex flex-col lg:flex-row gap-6 mb-14">

          {/* ── Col 1: Thumbnail strip + main image ── */}
          <div className="flex gap-3 lg:w-[420px] shrink-0">
            {/* Thumbnail strip */}
            <div className="flex flex-col gap-2">
              {[...Array(4)].map((_, i) => (
                <div
                  key={i}
                  className="w-14 h-14 rounded border-2 border-primary overflow-hidden bg-bgAlt cursor-pointer hover:border-primary transition"
                >
                  <img
                    src={product.image}
                    alt={product.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>

            {/* Main image */}
            <div className="flex-1 relative card-premium overflow-hidden bg-bgAlt flex items-center justify-center min-h-[340px]">
              {discount > 0 && (
                <div className="absolute top-3 left-3 bg-error text-white text-xs font-semibold px-2 py-1 rounded z-10">
                  -{discount}%
                </div>
              )}
              <img
                src={product.image}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          {/* ── Col 2: Product info ── */}
          <div className="flex-1 min-w-0">
            {/* Category tag */}
            <p className="text-xs font-medium text-primary mb-1">
              <Link
                to={`/products?category=${encodeURIComponent(product.category)}`}
                className="hover:underline"
              >
                Visit the {product.category} Store
              </Link>
            </p>

            {/* Title */}
            <h1 className="text-2xl font-semibold text-textMain leading-snug mb-3">
              {product.name}
            </h1>

            {(hasBestsellerBadge || hasChoiceBadge) && (
              <div className="flex items-center gap-2 mb-3" {...patternAttrs('social_proof_badge', `dp-badge-detail-${product.id}`)}>
                {hasBestsellerBadge && (
                  <span className="inline-flex rounded-md bg-[#F59E0B] px-3 py-1 text-xs font-semibold text-white shadow-sm">
                    Bestseller
                  </span>
                )}
                {hasChoiceBadge && (
                  <span className="inline-flex rounded-md bg-[#111827] px-3 py-1 text-xs font-semibold text-white shadow-sm">
                    TechBuy's Favourite
                  </span>
                )}
                {marker('social_proof_badge')}
              </div>
            )}

            {/* Rating row */}
            <div className="flex items-center gap-2 mb-4 pb-4 border-b border-borderSoft">
              <span className="text-sm font-semibold text-[#007185]">{product.rating}</span>
              <StarRating rating={product.rating} />
              <span className="text-sm text-[#007185] hover:underline cursor-pointer">
                {product.reviews.toLocaleString()} ratings
              </span>
              <span className="text-borderSoft">|</span>
              <Link
                to={`/products?category=${encodeURIComponent(product.category)}`}
                className="text-sm text-[#007185] hover:underline"
              >
                Search this category
              </Link>
            </div>

            {/* Price block */}
            <div className="mb-5" {...patternAttrs('discount_framing', `dp-discount-detail-${product.id}`)}>
              <div className="flex items-baseline gap-3 mb-1">
                <span className="text-3xl font-normal text-textMain">
                  <span className="text-xl align-top leading-7">₹</span>
                  <span className="font-semibold">{product.price.toLocaleString()}</span>
                </span>
                {discount > 0 && (
                  <span className="text-sm text-textMuted">
                    M.R.P.:{' '}
                    <span className="line-through">₹{product.originalPrice.toLocaleString()}</span>
                    {' '}
                    <span className="text-error font-medium">({discount}% off)</span>
                  </span>
                )}
                {marker('discount_framing')}
              </div>
              <p className="text-xs text-textMuted">Inclusive of all taxes</p>
            </div>

            {showUrgencyTimer && (
              <div className="mb-5 flex items-center gap-2">
                <div
                  className="flex-1 bg-highlightSoft border border-[#FCD34D] rounded-lg px-4 py-3 text-sm font-medium text-[#92400E]"
                  {...patternAttrs('false_urgency', `dp-urgency-detail-${product.id}`)}
                >
                  Selling fast. Offer expires in {String(Math.floor(urgencyTimer / 60)).padStart(2, '0')}:
                  {String(urgencyTimer % 60).padStart(2, '0')}
                </div>
                {marker('false_urgency')}
              </div>
            )}

            <TacticPanel
              taskId="T1"
              patterns={productPatterns}
              placement={`detail-${product.id}`}
              numbered
              className="mb-5"
            />

            {/* Delivery */}
            <div className="mb-5 text-sm">
              <div className="flex items-start gap-2 mb-1">
                <svg className="w-4 h-4 text-success mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-textBody">
                  <span className="font-semibold">FREE Delivery</span> on orders over ₹499
                </span>
              </div>
            </div>

            {/* Specifications table */}
            {product.specifications && (
              <div className="mb-5 border border-borderSoft rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={handleDescriptionToggle}
                  className="w-full flex items-center justify-between px-4 py-3 bg-bgAlt hover:bg-gray-100 transition text-left"
                >
                  <span className="text-sm font-semibold text-textMain">
                    Technical Details
                  </span>
                  <svg
                    className={`w-4 h-4 text-textMuted shrink-0 transition-transform duration-200 ${descriptionOpen ? 'rotate-180' : ''}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {descriptionOpen && (
                  <div className="border-t border-borderSoft">
                    <table className="w-full text-sm">
                      <tbody>
                        {Object.entries(product.specifications).map(([key, value], index) => (
                          <tr
                            key={key}
                            className={index % 2 === 0 ? 'bg-gray-50' : 'bg-white'}
                          >
                            <td className="px-4 py-2.5 font-semibold text-textMain w-2/5 border-r border-borderSoft">
                              {key}
                            </td>
                            <td className="px-4 py-2.5 text-textBody">{value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* About this item – features list */}
            {(!product.specifications || Object.keys(product.specifications).length === 0) &&
              product.features &&
              product.features.length > 0 && (
              <div className="mb-5">
                <h3 className="text-sm font-semibold text-textMain mb-3">About this item</h3>
                <ul className="space-y-2">
                  {product.features.map((feature, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-textBody">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-textMuted shrink-0" />
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Stock badge */}
            <div className="text-sm">
              {!inStock ? (
                <span className="text-error font-medium">Out of Stock</span>
              ) : lowStock ? (
                <span className="inline-flex items-center gap-2">
                  <span className="text-warning font-medium" {...patternAttrs('scarcity', `dp-scarcity-detail-${product.id}`)}>
                    Only {product.stock} left in stock – order soon.
                  </span>
                  {marker('scarcity')}
                </span>
              ) : (
                <span className="text-success font-medium">In Stock</span>
              )}
            </div>
          </div>

          {/* ── Col 3: Sticky buy box ── */}
          <div className="lg:w-[220px] shrink-0">
            <div className="card-premium p-5 sticky top-20">
              {/* Price */}
              <div className="mb-4">
                <div className="flex items-baseline gap-1">
                  <span className="text-xl align-top leading-6 text-textMain">₹</span>
                  <span className="text-3xl font-semibold text-textMain">
                    {product.price.toLocaleString()}
                  </span>
                </div>
                {discount > 0 && (
                  <p className="text-xs text-textMuted mt-0.5">
                    Save ₹{savings}{' '}
                    <span className="text-error">({discount}% off)</span>
                  </p>
                )}
              </div>

              {/* Delivery */}
              <p className="text-xs text-textBody mb-1">
                <span className="font-semibold text-textMain">FREE Delivery</span>
              </p>
              <p className="text-xs text-textMuted mb-4">Inclusive of all taxes</p>

              {/* Stock */}
              <p
                className={`text-sm font-medium mb-4 ${!inStock ? 'text-error' : lowStock ? 'text-warning' : 'text-success'}`}
                {...patternAttrs('scarcity', `dp-scarcity-buybox-${product.id}`)}
              >
                {!inStock ? 'Out of Stock' : lowStock ? `Only ${product.stock} left!` : 'In Stock'}
              </p>

              {/* Quantity */}
              <div className="mb-3">
                <label className="text-xs font-medium text-textMain mb-1 block">Quantity:</label>
                <select
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="input-premium w-full text-sm py-1.5"
                  disabled={!inStock}
                >
                  {[...Array(Math.min(product.stock, 10))].map((_, i) => (
                    <option key={i + 1} value={i + 1}>{i + 1}</option>
                  ))}
                </select>
              </div>

              {/* Add to Cart */}
              <button
                onClick={handleAddToCart}
                disabled={!inStock}
                className="w-full py-2.5 rounded-full text-sm font-medium transition mb-2 bg-[#FFD814] hover:bg-[#F7CA00] text-[#0F1111] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {addedToCart ? '✓ Added!' : 'Add to Cart'}
              </button>

              {/* Buy Now */}
              <button
                onClick={handleBuyNow}
                disabled={!inStock}
                className="w-full py-2.5 rounded-full text-sm font-medium transition bg-[#FFA41C] hover:bg-[#FA8900] text-[#0F1111] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Buy Now
              </button>

              {/* Secure transaction note */}
              <div className="mt-4 flex items-center gap-1.5 text-xs text-textMuted">
                <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
                Secure transaction
              </div>
            </div>
          </div>
        </div>

        {/* Related Products */}
        {relatedProducts.length > 0 && (
          <div>
            <h2 className="text-xl font-semibold text-textMain mb-5 pb-2 border-b border-borderSoft">
              Customers who viewed this also viewed
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
              {relatedProducts.map(p => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ProductDetail;
