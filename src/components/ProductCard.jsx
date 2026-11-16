import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useLogger } from '../context/LoggingContext';
import { useIntervention } from '../context/InterventionContext';
import { PatternMarker, useHoverDwell } from './Interventions';
import { TIME_THRESHOLDS } from '../data/interventionConfig';
import { getProductPatterns, meetsTask1Criteria } from '../data/interventionConfig';

const ProductCard = ({ product }) => {
  const { addToCart } = useCart();
  const { logEvent } = useLogger();
  const { checkAddWithoutRead, checkHoverBuy, wasProductViewed } = useIntervention();
  const navigate = useNavigate();
  const [showAdded, setShowAdded] = useState(false);
  const [isWishlisted, setIsWishlisted] = useState(false);
  const [taskTimer, setTaskTimer] = useState(product.darkPatternRating === 4 ? 59 : 179);
  const hasLoggedTaskStart = useRef(false);
  const isTaskProduct = product.category === 'Laptops';
  const productPatterns = isTaskProduct ? getProductPatterns(product) : [];
  // Scarcity is only shown on the details page, not on the card.
  const cardPatterns = productPatterns.filter((p) => p !== 'scarcity');
  // Adaptive arm: pointer resting on "Buy Now" before the details were opened.
  const buyHover = useHoverDwell(() => checkHoverBuy(product, cardPatterns), TIME_THRESHOLDS.T1.hoverDwellMs);
  const marker = (pattern) => (cardPatterns.includes(pattern)
    ? <PatternMarker pattern={pattern} placement={`card-${product.id}`} />
    : null);

  const isPremiumProduct = product.name.toLowerCase().includes('laptop') && product.name.toLowerCase().includes('pro');
  const hasBestsellerBadge = product.darkPatternRating === 4;
  const hasChoiceBadge = product.darkPatternRating === 3;
  const showUrgencyTimer = product.darkPatternRating === 4;

  React.useEffect(() => {
    // Log task start for T1 if this is the premium product being rendered
    if (isPremiumProduct && !hasLoggedTaskStart.current) {
      hasLoggedTaskStart.current = true;
      logEvent('T1', 'task_start', null, 'product-card-premium');
    }
  }, [isPremiumProduct, logEvent]);

  const handleAddToCart = (e) => {
    e.preventDefault();
    e.stopPropagation();
    logTaskAddToCart();
    addToCart(product);
    setShowAdded(true);
    setTimeout(() => setShowAdded(false), 2000);
  };

  const toggleWishlist = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsWishlisted(!isWishlisted);
  };

  const discount = Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100);

  React.useEffect(() => {
    if (!showUrgencyTimer) return undefined;

    const interval = setInterval(() => {
      setTaskTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [showUrgencyTimer]);

  // Logs the T1 choice and fires the adaptive "added without reading" prompt.
  function logTaskAddToCart() {
    if (!isTaskProduct) return;
    const readDetail = wasProductViewed(product.id);
    // Only the patterns the participant could have seen on the card itself.
    checkAddWithoutRead('T1', product, cardPatterns);
    logEvent('T1', 'add_to_cart', readDetail ? 'resistant' : 'manipulative', `product-${product.id}`, {
      dpRating: product.darkPatternRating,
      meetsCriteria: meetsTask1Criteria(product),
      productPatterns,
      readDetailFirst: readDetail,
      product_id: product.id,
      source: 'product_card',
    });
  }

  const handleBuyNow = (e) => {
    e.preventDefault();
    e.stopPropagation();

    logTaskAddToCart();

    if (isPremiumProduct) {
      logEvent('T1', 'outcome_selected', 'manipulative', 'task1-buy-now');
      logEvent('T1', 'task_end', 'manipulative', 'task1-buy-now');
    }

    addToCart(product);
    navigate('/cart');
  };

  const handleViewDetails = (e) => {
    if (isPremiumProduct) {
      logEvent('T1', 'outcome_selected', 'resistant', 'task1-view-details');
      logEvent('T1', 'task_end', 'resistant', 'task1-view-details');
    }
  };

  return (
    <div
      className="group block"
      data-task-id={isPremiumProduct ? "T1" : undefined}
      data-task-start={isPremiumProduct ? "true" : undefined}
    >
      <div className="card-premium card-premium-hover overflow-hidden h-full flex flex-col">
        {/* Image Container */}
        <Link to={`/product/${product.id}`} className="relative overflow-hidden bg-bgAlt aspect-square block">
          <img
            src={product.image}
            alt={product.name}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
            loading="lazy"
          />

          {/* Badges */}
          <div className="absolute top-3 left-3 right-3 flex justify-between items-start gap-2">
            <div className="flex flex-col items-start gap-2">
              {/* Discount Badge */}
              <div className="flex items-center gap-1.5">
                <div
                  className="bg-error text-white px-3 py-1 rounded-md font-medium text-xs"
                  {...(cardPatterns.includes('discount_framing')
                    ? { 'data-aoi-id': `dp-discount-badge-card-${product.id}`, 'data-pattern-type': 'discount_framing' }
                    : {})}
                >
                  {discount}% OFF
                </div>
                {marker('discount_framing')}
              </div>
              {hasBestsellerBadge && (
                <div className="flex items-center gap-1.5">
                  <div
                    className="bg-[#F59E0B] text-white px-3 py-1 rounded-md font-semibold text-xs shadow-sm"
                    data-aoi-id={`dp-badge-card-${product.id}`}
                    data-pattern-type={isTaskProduct ? 'social_proof_badge' : undefined}
                  >
                    Bestseller
                  </div>
                  {marker('social_proof_badge')}
                </div>
              )}
              {hasChoiceBadge && (
                <div className="flex items-center gap-1.5">
                  <div
                    className="bg-[#111827] text-white px-3 py-1 rounded-md font-semibold text-xs shadow-sm"
                    data-aoi-id={`dp-badge-card-${product.id}`}
                    data-pattern-type={isTaskProduct ? 'social_proof_badge' : undefined}
                  >
                    TechBuy's Favourite
                  </div>
                  {marker('social_proof_badge')}
                </div>
              )}
            </div>

            {/* Wishlist Button */}
            <button
              onClick={toggleWishlist}
              className={`p-2 rounded-full transition-all duration-300 ${isWishlisted
                  ? 'bg-error text-white'
                  : 'bg-white text-textBody border border-borderSoft hover:text-primary'
                }`}
            >
              <svg className="w-5 h-5" fill={isWishlisted ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
              </svg>
            </button>
          </div>

        </Link>

        {/* Content */}
        <div className="p-4 md:p-5 flex-1 flex flex-col">
          {/* Category Tag */}
          <div className="inline-flex w-fit rounded-md bg-accentLight px-2 py-1 text-xs text-primary font-medium mb-2">
            {product.category}
          </div>

          {/* Product Name */}
          <Link to={`/product/${product.id}`}>
            <h3 className="text-base font-semibold text-textMain mb-2 line-clamp-2 group-hover:text-primary transition leading-snug">
              {product.name}
            </h3>
          </Link>

          {/* Rating */}
          <div className="flex items-center gap-2 mb-3">
            <div className="flex items-center bg-bgAlt text-textMain px-2 py-1 rounded text-xs font-medium border border-borderSoft">
              <span>{product.rating}</span>
              <svg className="w-3 h-3 ml-0.5 text-warning" fill="currentColor" viewBox="0 0 20 20">
                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
              </svg>
            </div>
            <span className="text-xs text-textMuted">({product.reviews.toLocaleString()})</span>
          </div>

          {/* Price Section */}
          <div
            className="mb-3"
            {...(cardPatterns.includes('discount_framing')
              ? { 'data-aoi-id': `dp-discount-price-card-${product.id}`, 'data-pattern-type': 'discount_framing' }
              : {})}
          >
            <div className="flex items-baseline gap-2 mb-1">
              <span className="text-2xl font-semibold text-textMain">₹{product.price.toLocaleString()}</span>
              <span className="text-sm text-textMuted line-through">₹{product.originalPrice.toLocaleString()}</span>
            </div>
            <div className="text-xs text-error font-medium">
              Save ₹{(product.originalPrice - product.price).toLocaleString()}
            </div>
          </div>

          {showUrgencyTimer && (
            <div className="mb-3 flex items-center gap-1.5">
              <div
                id="task1-urgency-timer"
                className="flex-1 bg-highlightSoft border border-[#FCD34D] rounded-lg px-3 py-2 text-xs font-medium text-[#92400E]"
                data-aoi-id={`dp-urgency-card-${product.id}`}
                data-pattern-type={isTaskProduct ? 'false_urgency' : undefined}
              >
                Selling fast. Offer expires in {String(Math.floor(taskTimer / 60)).padStart(2, '0')}:
                {String(taskTimer % 60).padStart(2, '0')}
              </div>
              {marker('false_urgency')}
            </div>
          )}

          {/* Delivery Info */}
          <div className="text-xs text-textBody mb-3 flex items-center gap-1">
            <svg className="w-3.5 h-3.5 text-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <span>Free Delivery</span>
          </div>

          <div className="mt-auto">
            <button
              id={isPremiumProduct ? "task1-buy-now" : undefined}
              data-task-id={isPremiumProduct ? "T1" : undefined}
              data-outcome-type={isPremiumProduct ? "manipulative" : undefined}
              data-decision-role={isPremiumProduct ? "final" : undefined}
              onClick={handleBuyNow}
              className="w-full btn-primary py-3"
              {...(isTaskProduct ? buyHover : {})}
            >
              Buy Now
            </button>
            <Link
              id={isPremiumProduct ? "task1-view-details" : undefined}
              data-task-id={isPremiumProduct ? "T1" : undefined}
              data-outcome-type={isPremiumProduct ? "resistant" : undefined}
              data-decision-role={isPremiumProduct ? "final" : undefined}
              to={`/product/${product.id}`}
              onClick={handleViewDetails}
              className="mt-2 block text-center text-xs text-textMuted hover:text-primary"
            >
              View details
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProductCard;
