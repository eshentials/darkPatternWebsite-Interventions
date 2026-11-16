import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import { products, getCategories } from '../data/products';
import { TacticPanel } from '../components/Interventions';
import { getProductPatterns } from '../data/interventionConfig';

const Products = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlCategory = searchParams.get('category') || 'All';
  const urlQuery    = searchParams.get('q') || '';
  const forcedSearchCategory = 'Laptops';
  const effectiveCategory = urlQuery.trim() ? forcedSearchCategory : urlCategory;

  const [selectedCategory, setSelectedCategory] = useState(effectiveCategory);
  const [sortBy, setSortBy]                     = useState('featured');

  // Sync state when URL params change (e.g. from header search)
  useEffect(() => {
    setSelectedCategory(urlQuery.trim() ? forcedSearchCategory : (searchParams.get('category') || 'All'));
  }, [searchParams, urlQuery]);

  const categories = urlQuery.trim() ? [forcedSearchCategory] : ['All', ...getCategories()];

  const handleCategoryChange = (cat) => {
    setSelectedCategory(cat);
    const next = new URLSearchParams(searchParams);
    if (cat === 'All') next.delete('category');
    else next.set('category', cat);
    setSearchParams(next);
  };

  const handleSortChange = (val) => {
    setSortBy(val);
  };

  const filteredAndSortedProducts = useMemo(() => {
    let filtered = products;

    // Text search filter
    if (urlQuery) {
      const q = urlQuery.toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
      );
    }

    // Category filter
    if (effectiveCategory !== 'All') {
      filtered = filtered.filter((p) => p.category === effectiveCategory);
    }

    // Always sort by darkPatternRating descending first, then apply secondary sort
    filtered = [...filtered].sort((a, b) => b.darkPatternRating - a.darkPatternRating);

    // Secondary sort
    switch (sortBy) {
      case 'price-low':
        filtered = [...filtered].sort((a, b) =>
          a.price !== b.price ? a.price - b.price : b.darkPatternRating - a.darkPatternRating
        );
        break;
      case 'price-high':
        filtered = [...filtered].sort((a, b) =>
          a.price !== b.price ? b.price - a.price : b.darkPatternRating - a.darkPatternRating
        );
        break;
      case 'discount':
        filtered = [...filtered].sort((a, b) => {
          const discountA = (a.originalPrice - a.price) / a.originalPrice;
          const discountB = (b.originalPrice - b.price) / b.originalPrice;
          return discountB !== discountA
            ? discountB - discountA
            : b.darkPatternRating - a.darkPatternRating;
        });
        break;
      case 'rating':
        filtered = [...filtered].sort((a, b) =>
          a.rating !== b.rating ? b.rating - a.rating : b.darkPatternRating - a.darkPatternRating
        );
        break;
      default:
        // "featured" — darkPatternRating desc is already applied above
        break;
    }

    return filtered;
  }, [effectiveCategory, sortBy, urlQuery]);

  const isSearching = urlQuery.trim().length > 0;

  // Tactics shown on the listed laptop cards (scarcity only appears on detail pages).
  const listingPatterns = [...new Set(
    filteredAndSortedProducts
      .filter((p) => p.category === 'Laptops')
      .flatMap((p) => getProductPatterns(p))
      .filter((p) => p !== 'scarcity')
  )];

  return (
    <div className="min-h-screen bg-white">
      <div className="site-container section-block">

        {/* Results header — Amazon style */}
        <div className="mb-6">
          {isSearching ? (
            <>
              {/* Breadcrumb */}
              <nav className="text-xs text-textMuted mb-2 flex items-center gap-1.5">
                <Link to="/" className="hover:text-primary hover:underline">Home</Link>
                <span>›</span>
                {selectedCategory !== 'All' && (
                  <>
                    <button
                      onClick={() => handleCategoryChange('All')}
                      className="hover:text-primary hover:underline"
                    >
                      {selectedCategory}
                    </button>
                    <span>›</span>
                  </>
                )}
                <span className="text-textBody">&ldquo;{urlQuery}&rdquo;</span>
              </nav>

              {/* Results summary */}
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-sm text-textMuted">
                  1-{filteredAndSortedProducts.length} of{' '}
                  <strong className="text-textMain">{filteredAndSortedProducts.length} results</strong>
                  {' '}for
                </span>
                <span className="text-lg font-medium text-error">&ldquo;{urlQuery}&rdquo;</span>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-baseline gap-2">
              <h1 className="text-3xl font-semibold text-textMain">
                {selectedCategory === 'All' ? 'All Products' : selectedCategory}
              </h1>
              <span className="text-sm text-textMuted">
                ({filteredAndSortedProducts.length} items)
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* ── Sidebar filters ── */}
          <aside className="w-full lg:w-56 shrink-0">
            <div className="card-premium p-4 sticky top-20">
              {/* Category */}
              <div className="mb-5">
                <h3 className="text-sm font-semibold text-textMain mb-3 pb-2 border-b border-borderSoft">
                  Department
                </h3>
                <ul className="space-y-1">
                  {categories.map((cat) => (
                    <li key={cat}>
                      <button
                        onClick={() => handleCategoryChange(cat)}
                        className={`w-full text-left text-sm py-1 px-2 rounded transition ${
                          selectedCategory === cat
                            ? 'font-semibold text-primary bg-accentLight'
                            : 'text-textBody hover:text-primary hover:bg-bgAlt'
                        }`}
                      >
                        {cat}
                        {cat !== 'All' && (
                          <span className="ml-1 text-xs text-textMuted">
                            ({products.filter((p) => p.category === cat).length})
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Average rating filter visual */}
              <div>
                <h3 className="text-sm font-semibold text-textMain mb-3 pb-2 border-b border-borderSoft">
                  Avg. Customer Review
                </h3>
                <ul className="space-y-1">
                  {[4, 3, 2].map((stars) => (
                    <li key={stars} className="flex items-center gap-1.5 text-sm text-textBody">
                      <div className="flex">
                        {[...Array(5)].map((_, i) => (
                          <svg
                            key={i}
                            className={`w-3.5 h-3.5 ${i < stars ? 'text-warning' : 'text-gray-200'}`}
                            fill="currentColor"
                            viewBox="0 0 20 20"
                          >
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                          </svg>
                        ))}
                      </div>
                      <span>& Up</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </aside>

          {/* ── Main content ── */}
          <div className="flex-1 min-w-0">
            {/* Sort bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5 py-3 px-4 bg-bgAlt rounded-lg border border-borderSoft">
              <p className="text-sm text-textBody">
                {isSearching
                  ? `Showing ${filteredAndSortedProducts.length} results`
                  : `${filteredAndSortedProducts.length} products`}
              </p>
              <div className="flex items-center gap-2">
                <label className="text-sm text-textBody font-medium whitespace-nowrap">Sort by:</label>
                <select
                  value={sortBy}
                  onChange={(e) => handleSortChange(e.target.value)}
                  className="input-premium text-sm py-1.5"
                >
                  <option value="featured">Featured</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                  <option value="discount">Biggest Discount</option>
                  <option value="rating">Avg. Customer Review</option>
                </select>
              </div>
            </div>

            <TacticPanel
              taskId="T1"
              patterns={listingPatterns}
              placement="listing"
              numbered
              className="mb-5 max-w-2xl"
            />

            {/* Product grid */}
            {filteredAndSortedProducts.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {filteredAndSortedProducts.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            ) : (
              <div className="py-20 text-center">
                <svg className="w-16 h-16 mx-auto text-textMuted mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <h2 className="text-xl font-semibold text-textMain mb-2">No results found</h2>
                {isSearching && (
                  <p className="text-textBody mb-1">
                    No results for <strong>&ldquo;{urlQuery}&rdquo;</strong>
                    {selectedCategory !== 'All' && ` in ${selectedCategory}`}.
                  </p>
                )}
                <p className="text-sm text-textMuted mb-6">Try different keywords or browse all products.</p>
                <button
                  onClick={() => {
                    const next = new URLSearchParams();
                    setSearchParams(next);
                    setSelectedCategory('All');
                  }}
                  className="btn-primary"
                >
                  Browse all products
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Products;
