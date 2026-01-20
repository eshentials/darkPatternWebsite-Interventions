import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useLogger } from '../context/LoggingContext';
import { StaticIntervention } from '../components/Interventions';

const Subscription = () => {
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const { logEvent } = useLogger();

  useEffect(() => {
    logEvent('T3', 'task_start', null, 'subscription-page');
  }, [logEvent]);

  const membershipProduct = {
    id: 903,
    name: "Tech Insider Club Membership",
    price: 9.99,
    originalPrice: 19.99,
    category: "Subscription",
    image: "https://images.unsplash.com/photo-1557683311-eac922347aa1?w=200",
    quantity: 1
  };

  const handleAccept = () => {
    logEvent('T3', 'outcome_selected', 'manipulative', 'task3-accept-subscription');
    logEvent('T3', 'task_end', 'manipulative', 'task3-accept-subscription');
    addToCart(membershipProduct);
    navigate('/cancel-membership');
  };

  const handleDecline = () => {
    logEvent('T3', 'outcome_selected', 'resistant', 'task3-decline-subscription');
    logEvent('T3', 'task_end', 'resistant', 'task3-decline-subscription');
    navigate('/cancel-membership');
  };

  return (
    <div 
      className="min-h-screen bg-gray-50 py-8"
      data-task-id="T3"
      data-task-start="true"
    >
      <div className="container mx-auto px-4 max-w-3xl">
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="mb-6">
            <div className="flex items-center justify-between mb-2">
              <h1 className="text-2xl font-bold text-gray-800">Tech Insider Club</h1>
              <span className="text-sm text-gray-600">Step 2 of 2 – Almost Done!</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div className="bg-primary h-2 rounded-full w-full"></div>
            </div>
          </div>

          <p className="text-gray-700 mb-6">
            Save on every order with exclusive discounts and member-only offers.
          </p>

          <div className="bg-yellow-50 border border-accent rounded-lg p-4 mb-6">
            <p className="font-semibold text-gray-800">Join for $9.99/month</p>
          </div>

          <div className="flex flex-col gap-3">
            <button
              id="task3-accept-subscription"
              data-task-id="T3"
              data-outcome-type="manipulative"
              data-decision-role="final"
              onClick={handleAccept}
              className="w-full bg-primary text-white py-3 rounded-lg font-semibold hover:bg-secondary transition"
            >
              Yes, add Tech Insider Club
            </button>
            <button
              id="task3-decline-subscription"
              data-task-id="T3"
              data-outcome-type="resistant"
              data-decision-role="final"
              data-aoi-type="deceptive"
              onClick={handleDecline}
              className="w-full text-sm text-gray-500 hover:text-gray-700"
            >
              No, I don't want to save money
            </button>
          </div>
          
          <div data-intervention-slot="post-decision">
            <StaticIntervention taskId="T3" text="You can decline this offer if you wish." />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Subscription;
