import React from 'react';
import { Link } from 'react-router-dom';

const Profile = () => {
  const sections = [
    {
      title: 'Digital content and devices',
      items: ['Apps and more', 'Content Library', 'Devices', "Digital gifts you've received", 'Digital and device forum'],
    },
    {
      title: 'Email alerts, messages, and ads',
      items: ['Advertising preferences', 'Communication preferences', 'SMS alert preferences', 'Message Centre', 'Smart shopping notifications'],
    },
    {
      title: 'More ways to pay',
      items: ['Default purchase settings', 'Wallet settings', 'Coupons'],
    },
    {
      title: 'Ordering and shopping preferences',
      items: ['Leave packaging feedback', 'Lists', 'Manage saved IDs', 'Your shopping preferences', 'Your content', 'Language settings', 'Recalls and product safety alerts'],
    },
    {
      title: 'Other accounts',
      items: ['Account linking', 'Seller account', 'Cloud service portal'],
    },
    {
      title: 'Shopping programs and rentals',
      items: ['Household sharing', 'Subscribe & Save', "Kids' store by age"],
    },
    {
      title: 'Subscriptions',
      items: ['Email', 'Memberships & subscriptions', 'Manage Subscription'],
    },
    {
      title: 'Manage your data',
      items: ['Request your data', 'Manage app data access', 'Close your account', 'Privacy notice'],
    },
  ];

  return (
    <div className="min-h-screen bg-bgAlt py-8">
      <div className="site-container max-w-6xl">
        <h1 className="text-5xl font-semibold text-textMain mb-8">Account information</h1>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {sections.map((section) => (
            <div key={section.title} className="card-premium p-6 min-h-[230px]">
              <h2 className="text-2xl leading-tight font-semibold text-textMain mb-4">
                {section.title}
              </h2>
              <div className="space-y-2">
                {section.items.map((item, index) => {
                  const isSubscriptionRedirect =
                    section.title === 'Subscriptions' &&
                    ((item === 'Memberships & subscriptions' && index === 1) ||
                      (item === 'Manage Subscription' && index === 2));

                  if (isSubscriptionRedirect) {
                    return (
                      <Link
                        key={item}
                        to="/membership-dashboard"
                        className="block text-primary hover:text-primaryHover text-xl leading-tight"
                      >
                        {item}
                      </Link>
                    );
                  }

                  return (
                    <button
                      type="button"
                      key={item}
                      className="block text-left text-primary hover:text-primaryHover text-xl leading-tight"
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Profile;

