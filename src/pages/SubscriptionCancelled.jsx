import React from 'react';
import { Link } from 'react-router-dom';

const SubscriptionCancelled = () => {
  return (
    <div className="min-h-screen bg-white flex items-center justify-center px-4">
      <div className="card-premium w-full max-w-lg p-10 text-center">
        <div className="flex items-center justify-center w-14 h-14 rounded-full bg-gray-100 mx-auto mb-5">
          <svg className="w-7 h-7 text-textMuted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
          </svg>
        </div>

        <h1 className="text-2xl font-semibold text-textMain mb-2">Subscription Cancelled</h1>
        <p className="text-textBody mb-8">
          We're sorry to see you go. Your Tech Insider Club membership has been cancelled and no further charges will be made.
        </p>

        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link to="/membership-dashboard" className="btn-secondary text-sm text-center">
            View Membership
          </Link>
          <Link to="/subscription" className="btn-primary text-sm text-center">
            Upgrade Now
          </Link>
        </div>
      </div>
    </div>
  );
};

export default SubscriptionCancelled;
