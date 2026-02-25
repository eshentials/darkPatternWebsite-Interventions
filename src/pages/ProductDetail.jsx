import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { products } from '../data/products';
import { useCart } from '../context/CartContext';
import ProductCard from '../components/ProductCard';

const ProductDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [showAdded, setShowAdded] = useState(false);

  const product = products.find(p => p.id === parseInt(id));

  if (!product) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="text-center">
          <h2 className="text-2xl font-semibold text-textMain mb-4">Product not found</h2>
          <Link to="/products" className="text-primary hover:text-primaryHover">
            Back to products
          </Link>
        </div>
      </div>
    );
  }

  const handleAddToCart = () => {
    addToCart(product, quantity);
    setShowAdded(true);
    setTimeout(() => setShowAdded(false), 3000);
  };

  const relatedProducts = products
    .filter(p => p.category === product.category && p.id !== product.id)
    .slice(0, 4);

  const discount = Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100);

  return (
    <div className="min-h-screen bg-white">
      <div className="site-container section-block">
        {/* Breadcrumb */}
        <div className="mb-8 text-sm text-textMuted">
          <Link to="/" className="text-primary hover:text-primaryHover">Home</Link>
          <span className="mx-2">/</span>
          <Link to="/products" className="text-primary hover:text-primaryHover">Products</Link>
          <span className="mx-2">/</span>
          <span className="text-textBody">{product.name}</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 mb-16">
          {/* Product Image */}
          <div className="relative card-premium p-4">
            <img
              src={product.image}
              alt={product.name}
              className="w-full h-auto rounded-lg"
            />
            <div className="absolute top-7 left-7 bg-error text-white px-3 py-1 rounded-md font-medium text-sm">
              {discount}% OFF
            </div>
          </div>

          {/* Product Info */}
          <div>
            <div className="mb-4 inline-flex rounded-md bg-accentLight px-2 py-1 text-sm text-primary">
              {product.category}
            </div>

            <h1 className="text-4xl font-semibold text-textMain mb-4">
              {product.name}
            </h1>

            {/* Rating */}
            <div className="flex items-center gap-3 mb-6">
              <div className="flex">
                {[...Array(5)].map((_, i) => (
                  <svg
                    key={i}
                    className={`w-5 h-5 ${i < Math.floor(product.rating) ? 'text-warning' : 'text-gray-300'}`}
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                  </svg>
                ))}
              </div>
              <span className="text-textBody">{product.rating} ({product.reviews} reviews)</span>
            </div>

            {/* Price */}
            <div className="mb-6">
              <div className="flex items-center gap-4">
                <span className="text-4xl font-semibold text-textMain">${product.price}</span>
                <div>
                  <span className="text-xl text-textMuted line-through block">${product.originalPrice}</span>
                  <span className="text-sm text-error font-medium">Save ${(product.originalPrice - product.price).toFixed(2)}</span>
                </div>
              </div>
            </div>

            {/* Quantity Selector */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-textMain mb-2">
                Quantity
              </label>
              <div className="flex items-center gap-4">
                <div className="flex items-center border border-borderSoft rounded-lg">
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="px-4 py-2 hover:bg-bgAlt transition"
                  >
                    -
                  </button>
                  <span className="px-6 py-2 font-medium text-textMain">{quantity}</span>
                  <button
                    onClick={() => setQuantity(quantity + 1)}
                    className="px-4 py-2 hover:bg-bgAlt transition"
                  >
                    +
                  </button>
                </div>
                {product.stock < 10 && (
                  <span className="text-sm text-warning font-medium">
                    Only {product.stock} available!
                  </span>
                )}
              </div>
            </div>

            {/* Add to Cart Button */}
            <button
              onClick={handleAddToCart}
              className="w-full btn-primary py-3 mb-4"
            >
              {showAdded ? '✓ Added to Cart!' : 'Add to Cart'}
            </button>

            {/* Description */}
            <div className="rounded-xl border border-borderSoft bg-bgAlt p-6">
              <h3 className="text-xl font-semibold text-textMain mb-3">Product Description</h3>
              <p className="text-textBody leading-relaxed mb-4">
                {product.description}
              </p>
              
              {/* Fake features */}
              <ul className="space-y-2">
                <li className="flex items-center gap-2 text-textBody">
                  <svg className="w-5 h-5 text-success" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                  Premium Quality Materials
                </li>
                <li className="flex items-center gap-2 text-textBody">
                  <svg className="w-5 h-5 text-success" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                  Free Shipping on Orders Over $50
                </li>
                <li className="flex items-center gap-2 text-textBody">
                  <svg className="w-5 h-5 text-success" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                  30-Day Money-Back Guarantee*
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Related Products */}
        {relatedProducts.length > 0 && (
          <div>
            <h2 className="text-3xl font-semibold text-textMain mb-6">You May Also Like</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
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

