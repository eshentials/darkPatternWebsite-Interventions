import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const MembershipDashboard = () => {
  const { user } = useAuth();

  const profileDetails = [
    { label: 'Name', value: user?.name || 'Guest User' },
    { label: 'Email', value: user?.email || 'guest@techbuy.test' },
    { label: 'Role', value: user?.role || 'Customer' },
    { label: 'Member ID', value: user?.id || 'guest' },
  ];

  const membershipDetails = [
    { label: 'Plan', value: 'Tech Insider Club' },
    { label: 'Status', value: 'Active' },
    { label: 'Billing Cycle', value: 'Monthly' },
    { label: 'Next Payment', value: '20 Dec 2024' },
    { label: 'Amount', value: '$9.99' },
  ];

  return (
    <div className="min-h-screen bg-bgAlt py-8">
      <div className="site-container max-w-5xl">
        <h1 className="text-3xl font-semibold text-textMain mb-6">Membership Dashboard</h1>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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

          <div className="card-premium p-6">
            <h2 className="text-xl font-semibold text-textMain mb-4">Membership Details</h2>
            <div className="space-y-3">
              {membershipDetails.map((item) => (
                <div key={item.label} className="flex items-center justify-between border-b border-borderSoft pb-2">
                  <span className="text-sm text-textMuted">{item.label}</span>
                  <span className="text-sm text-textMain font-medium">{item.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 text-right">
          <Link to="/membership-terms" className="text-xs text-textMuted hover:text-primary underline">
            Manage membership
          </Link>
        </div>
      </div>
    </div>
  );
};

export default MembershipDashboard;
