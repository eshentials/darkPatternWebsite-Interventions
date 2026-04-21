import React from 'react';
import { Link } from 'react-router-dom';
import { profileSections } from '../data/profileSections';

const Profile = () => {
  const sections = profileSections;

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
                    ((item.title === 'Memberships & subscriptions' && index === 1) ||
                      (item.title === 'Manage Subscription' && index === 2));

                  if (isSubscriptionRedirect) {
                    return (
                      <Link
                        key={item.slug}
                        to="/membership-dashboard"
                        className="block text-primary hover:text-primaryHover text-xl leading-tight"
                      >
                        {item.title}
                      </Link>
                    );
                  }

                  return (
                    <Link
                      key={item.slug}
                      to={item.href}
                      className="block text-primary hover:text-primaryHover text-xl leading-tight"
                    >
                      {item.title}
                    </Link>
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

