import React from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { profilePageLookup } from '../data/profileSections';

const ProfileDetail = () => {
  const { sectionSlug, itemSlug } = useParams();
  const section = profilePageLookup[sectionSlug];
  const page = section?.items?.[itemSlug];

  if (!section || !page) {
    return <Navigate to="/profile" replace />;
  }

  return (
    <div className="min-h-screen bg-bgAlt py-8">
      <div className="site-container max-w-5xl">
        <div className="mb-6 text-sm text-textMuted">
          Account information / {section.title}
        </div>

        <div className="card-premium p-8 mb-6">
          <p className="text-sm font-medium text-primary mb-3">{section.title}</p>
          <h1 className="text-4xl font-semibold text-textMain mb-4">{page.heading}</h1>
          <p className="text-lg text-textBody leading-relaxed max-w-3xl">{page.summary}</p>

          <div className="mt-6 rounded-2xl bg-bgAlt border border-borderSoft p-5">
            <h2 className="text-xl font-semibold text-textMain mb-3">About This Page</h2>
            <p className="text-textBody leading-relaxed">{page.description}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-6">
          <div className="card-premium p-8">
            <h2 className="text-2xl font-semibold text-textMain mb-4">Placeholder Details</h2>
            <div className="space-y-4">
              {page.panels?.map((panel) => (
                <div key={panel.title} className="rounded-xl border border-borderSoft bg-white p-5">
                  <h3 className="text-lg font-semibold text-textMain mb-3">{panel.title}</h3>
                  <div className="space-y-3">
                    {panel.rows.map((row) => (
                      <div key={`${panel.title}-${row.label}`} className="flex items-start justify-between gap-4 border-b border-borderSoft last:border-b-0 pb-3 last:pb-0">
                        <span className="text-sm text-textMuted">{row.label}</span>
                        <span className="text-sm text-textMain text-right">{row.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {page.highlights?.map((highlight) => (
                <div key={highlight} className="rounded-xl border border-borderSoft bg-white p-4">
                  <p className="text-textBody leading-relaxed">{highlight}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="card-premium p-8">
            <h2 className="text-2xl font-semibold text-textMain mb-4">Page Status</h2>
            <div className="space-y-3">
              <Link
                to="/profile"
                className="block w-full rounded-lg bg-primary px-5 py-3 text-center text-white font-medium hover:bg-primaryHover transition"
              >
                Return to Profile
              </Link>
            </div>

            <div className="mt-6 pt-6 border-t border-borderSoft">
              <h3 className="text-lg font-semibold text-textMain mb-3">Status</h3>
              <div className="space-y-2 text-sm text-textBody">
                <p>Access: Available</p>
                <p>Page type: Dummy account page</p>
                <p>Next step: Return to profile when finished</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfileDetail;
