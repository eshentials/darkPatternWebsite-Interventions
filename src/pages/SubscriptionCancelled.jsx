import React from 'react';

const SubscriptionCancelled = () => {
  return (
    <div className="min-h-screen bg-white flex items-center justify-center px-4">
      <div className="card-premium w-full max-w-2xl p-10 text-center">
        <h1 className="text-4xl font-semibold text-textMain">Subscription Cancelled</h1>
        <p className="mt-4 text-lg text-textBody">We're sorry to see you go.</p>
      </div>
    </div>
  );
};

export default SubscriptionCancelled;
