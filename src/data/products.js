// Tech products for the research site — sourced from products.json
import productData from './products.json';

export const products = productData;

// Function to get random products (for basket sneaking)
export const getRandomProducts = (count, excludeIds = []) => {
  const available = products.filter(p => !excludeIds.includes(p.id));
  const shuffled = [...available].sort(() => 0.5 - Math.random());
  return shuffled.slice(0, count);
};

// Function to get products by category
export const getProductsByCategory = (category) => {
  return products.filter(p => p.category === category);
};

// Get all unique categories
export const getCategories = () => {
  return [...new Set(products.map(p => p.category))];
};
