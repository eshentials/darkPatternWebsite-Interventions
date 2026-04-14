import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const MembershipDashboard = () => {
  const { user, membershipStatus, membershipCancelled } = useAuth();

  const membershipStatusConfig = {
    active: {
      label: 'Active',
      highlight: 'success',
      details: [
        { label: 'Plan', value: 'Tech Insider Club' },
        { label: 'Status', value: 'Active', highlight: 'success' },
        { label: 'Billing Cycle', value: 'Monthly' },
        { label: 'Next Payment', value: '20 Dec 2024' },
        { label: 'Amount', value: '₹9.99' },
      ],
      title: 'Membership is active',
      description: 'Your Tech Insider Club benefits are available and billing will continue as normal.',
      ctaLabel: 'Manage membership',
      ctaHref: '/membership-terms',
    },
    paused: {
      label: 'Paused',
      highlight: 'warning',
      details: [
        { label: 'Plan', value: 'Tech Insider Club' },
        { label: 'Status', value: 'Paused', highlight: 'warning' },
        { label: 'Billing', value: 'No current fee' },
        { label: 'Resume', value: 'Available any time' },
      ],
      title: 'Your membership is paused',
      description: 'Your account is on hold with no fee, and you can come back and resume whenever you want.',
      ctaLabel: 'Review membership',
      ctaHref: '/membership-terms',
    },
    pending: {
      label: 'Cancellation in progress',
      highlight: 'warning',
      details: [
        { label: 'Plan', value: 'Tech Insider Club' },
        { label: 'Status', value: 'Cancellation in progress', highlight: 'warning' },
        { label: 'Current Access', value: 'Still not finalized' },
        { label: 'Action Needed', value: 'Finish or leave the request' },
      ],
      title: 'Your membership change is not finished',
      description: 'You started the cancellation flow but did not complete it yet, so the account is currently marked as in progress.',
      ctaLabel: 'Continue membership flow',
      ctaHref: '/membership-pause-prompt',
    },
    cancelled: {
      label: 'Cancelled',
      highlight: 'error',
      details: [
        { label: 'Plan', value: 'Tech Insider Club' },
        { label: 'Status', value: 'Cancelled', highlight: 'error' },
      ],
      title: 'You are no longer a member',
      description: 'Your Tech Insider Club benefits have ended. Upgrade to regain access.',
      ctaLabel: 'Upgrade Now',
      ctaHref: '/subscription',
    },
  };

  const currentMembership = membershipStatusConfig[membershipStatus] ?? membershipStatusConfig.active;

  const profileDetails = [
    { label: 'Name',      value: user?.name  || 'Guest User' },
    { label: 'Email',     value: user?.email || 'guest@techbuy.test' },
    { label: 'Role',      value: user?.role  || 'Customer' },
    { label: 'Member ID', value: user?.id    || 'guest' },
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
            <p className="text-sm text-textMuted mb-4">Current status: {currentMembership.label}</p>

            {membershipCancelled ? (
              <>
                <div className="space-y-3 mb-6">
                  {currentMembership.details.map((item) => (
                    <div key={item.label} className="flex items-center justify-between border-b border-borderSoft pb-2">
                      <span className="text-sm text-textMuted">{item.label}</span>
                      <span className={`text-sm font-semibold ${
                        item.highlight === 'error'   ? 'text-error'   :
                        item.highlight === 'warning' ? 'text-warning' :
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
                  <p className="text-sm font-semibold text-textMain mb-1">{currentMembership.title}</p>
                  <p className="text-xs text-textMuted mb-4">
                    {currentMembership.description}
                  </p>
                  <Link
                    to={currentMembership.ctaHref}
                    className="inline-block w-full btn-primary text-center text-sm py-2.5"
                  >
                    {currentMembership.ctaLabel}
                  </Link>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-3">
                  {currentMembership.details.map((item) => (
                    <div key={item.label} className="flex items-center justify-between border-b border-borderSoft pb-2">
                      <span className="text-sm text-textMuted">{item.label}</span>
                      <span className={`text-sm font-semibold ${
                        item.highlight === 'success' ? 'text-success' :
                        item.highlight === 'warning' ? 'text-warning' :
                        'text-textMain'
                      }`}>
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-6 rounded-lg border border-borderSoft bg-bgAlt p-4">
                  <p className="text-sm font-semibold text-textMain mb-1">{currentMembership.title}</p>
                  <p className="text-xs text-textMuted mb-3">{currentMembership.description}</p>
                  <Link to={currentMembership.ctaHref} className="text-xs text-textMuted hover:text-primary underline">
                    {currentMembership.ctaLabel}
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
