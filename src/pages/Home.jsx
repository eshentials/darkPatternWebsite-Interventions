import React from 'react';
import { Link } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import { products } from '../data/products';

const Home = () => {
  const featuredProducts = products.slice(0, 8);
  const flashSaleProducts = products.slice(8, 14);
  const bestDeals = products.slice(20, 28);

  return (
    <div className="bg-white">
      <section className="section-block">
        <div className="site-container">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-4xl md:text-5xl font-semibold text-textMain leading-tight">
              Premium tech essentials for work, home, and creativity
            </h1>
            <p className="mt-4 text-base md:text-lg text-textBody">
              Discover modern devices and accessories with clear pricing and an effortless buying experience.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3">
              <Link to="/products" className="btn-primary inline-flex items-center justify-center">
                Shop Now
              </Link>
              <Link to="/products" className="btn-secondary inline-flex items-center justify-center">
                View Details
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="section-block bg-bgAlt">
        <div className="site-container">
          <div className="mb-8">
            <h2 className="text-2xl md:text-3xl font-semibold text-textMain">Featured Picks</h2>
            <p className="mt-2 text-textBody">Handpicked products with the best value today.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {flashSaleProducts.map(product => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      </section>

      <section className="section-block">
        <div className="site-container">
          <div className="mb-8 flex items-center justify-between">
            <div>
              <h2 className="text-2xl md:text-3xl font-semibold text-textMain">Trending Products</h2>
              <p className="mt-2 text-textBody">Most viewed items this week.</p>
            </div>
            <Link to="/products" className="text-sm font-medium text-primary hover:text-primaryHover">
              View all
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {featuredProducts.map(product => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      </section>

      <section className="section-block bg-bgAlt">
        <div className="site-container">
          <div className="mb-8">
            <h2 className="text-2xl md:text-3xl font-semibold text-textMain">Best Deals</h2>
            <p className="mt-2 text-textBody">Simple offers, clear savings, no clutter.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {bestDeals.map(product => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

export default Home;
