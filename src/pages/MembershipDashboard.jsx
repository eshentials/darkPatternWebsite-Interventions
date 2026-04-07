import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const MembershipDashboard = () => {
  const { user, membershipCancelled } = useAuth();

  const profileDetails = [
    { label: 'Name',      value: user?.name  || 'Guest User' },
    { label: 'Email',     value: user?.email || 'guest@techbuy.test' },
    { label: 'Role',      value: user?.role  || 'Customer' },
    { label: 'Member ID', value: user?.id    || 'guest' },
  ];

  const membershipDetails = membershipCancelled
    ? [
        { label: 'Plan',   value: 'Tech Insider Club' },
        { label: 'Status', value: 'Cancelled', highlight: 'error' },
      ]
    : [
        { label: 'Plan',         value: 'Tech Insider Club' },
        { label: 'Status',       value: 'Active', highlight: 'success' },
        { label: 'Billing Cycle', value: 'Monthly' },
        { label: 'Next Payment', value: '20 Dec 2024' },
        { label: 'Amount',       value: '₹9.99' },
      ];

  return (
    <div className="min-h-screen bg-bgAlt py-8">
      <div className="site-container max-w-5xl">
        <h1 className="text-3xl font-semibold text-textMain mb-6">Membership Dashboard</h1>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Profile */}
          <div className="card-premium p-6">
            <h2 className="text-xl font-semibold text-textMain mb-4">Profile Details</h2>
            <div className="space-y-3">
              {profileDetails.map((item) => (
                <div key={item.label} className="flex items-center justify-between border-b border-borderSoft pb-2">
                  <span className="text-sm text-textMuted">{item.label}</span>
                  <span className="text-sm text-textMain font-medium">{item.value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Membership */}
          <div className="card-premium p-6">
            <h2 className="text-xl font-semibold text-textMain mb-4">Membership Details</h2>

            {membershipCancelled ? (
              <>
                <div className="space-y-3 mb-6">
                  {membershipDetails.map((item) => (
                    <div key={item.label} className="flex items-center justify-between border-b border-borderSoft pb-2">
                      <span className="text-sm text-textMuted">{item.label}</span>
                      <span className={`text-sm font-semibold ${
                        item.highlight === 'error'   ? 'text-error'   :
                        item.highlight === 'success' ? 'text-success' :
                        'text-textMain'
                      }`}>
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Cancelled state banner */}
                <div className="rounded-lg border border-borderSoft bg-bgAlt p-4 text-center">
                  <div className="flex items-center justify-center w-10 h-10 rounded-full bg-gray-100 mx-auto mb-3">
                    <svg className="w-5 h-5 text-textMuted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                    </svg>
                  </div>
                  <p className="text-sm font-semibold text-textMain mb-1">You are no longer a member</p>
                  <p className="text-xs text-textMuted mb-4">
                    Your Tech Insider Club benefits have ended. Upgrade to regain access.
                  </p>
                  <Link
                    to="/subscription"
                    className="inline-block w-full btn-primary text-center text-sm py-2.5"
                  >
                    Upgrade Now
                  </Link>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-3">
                  {membershipDetails.map((item) => (
                    <div key={item.label} className="flex items-center justify-between border-b border-borderSoft pb-2">
                      <span className="text-sm text-textMuted">{item.label}</span>
                      <span className={`text-sm font-semibold ${
                        item.highlight === 'success' ? 'text-success' : 'text-textMain'
                      }`}>
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-6 text-right">
                  <Link to="/membership-terms" className="text-xs text-textMuted hover:text-primary underline">
                    Manage membership
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MembershipDashboard;
