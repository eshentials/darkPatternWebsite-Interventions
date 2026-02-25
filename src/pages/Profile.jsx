import React from 'react';
import { Link } from 'react-router-dom';

const Profile = () => {
  const user = {
    name: 'Guest',
    email: 'guest@techbuy.test',
    joinedDate: new Date().toISOString()
  };

  return (
    <div className="min-h-screen bg-white py-8">
      <div className="site-container max-w-4xl">
        <h1 className="text-4xl font-semibold text-textMain mb-8">My Account</h1>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Account Info */}
          <div className="card-premium p-6">
            <h2 className="text-2xl font-semibold text-textMain mb-4">Account Information</h2>
            <div className="space-y-3">
              <div>
                <label className="text-sm text-textBody">Name</label>
                <p className="font-semibold text-textMain">{user.name}</p>
              </div>
              <div>
                <label className="text-sm text-textBody">Email</label>
                <p className="font-semibold text-textMain">{user.email}</p>
              </div>
              <div>
                <label className="text-sm text-textBody">Member Since</label>
                <p className="font-semibold text-textMain">
                  {new Date(user.joinedDate).toLocaleDateString()}
                </p>
              </div>
            </div>
            <Link
              to="/privacy-settings"
              className="mt-6 block text-center w-full btn-primary"
            >
              Privacy Settings
            </Link>
          </div>

          {/* Premium Membership */}
          <div className="card-premium p-6 text-textMain">
            <h2 className="text-2xl font-semibold mb-4">Tech Insider Club</h2>
            <p className="text-sm text-textBody mb-4">
              You're currently on our Insider plan
            </p>
            <div className="bg-highlightSoft rounded-lg p-4 mb-4 border border-[#FCD34D]">
              <p className="text-lg font-semibold">$9.99/month</p>
              <p className="text-sm text-[#92400E]">Billed monthly - Next payment: Dec 20, 2024</p>
            </div>
            <div className="space-y-2 text-sm mb-6">
              <div className="flex items-center gap-2">
                <svg className="w-5 h-5 text-success" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
                Free shipping on all orders
              </div>
              <div className="flex items-center gap-2">
                <svg className="w-5 h-5 text-success" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
                Exclusive deals and early access
              </div>
              <div className="flex items-center gap-2">
                <svg className="w-5 h-5 text-success" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
                Priority customer support
              </div>
            </div>
            
            <Link
              to="/cancel-membership"
              className="block text-center text-xs text-textBody hover:text-primary underline"
            >
              Manage subscription
            </Link>
          </div>

          {/* Order History */}
          <div className="card-premium p-6 md:col-span-2">
            <h2 className="text-2xl font-semibold text-textMain mb-4">Recent Orders</h2>
            <div className="text-center py-8 text-textBody">
              <svg className="w-16 h-16 mx-auto mb-4 text-textMuted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <p>No orders yet</p>
              <Link to="/products" className="text-primary hover:underline mt-2 inline-block">
                Start shopping
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Profile;

