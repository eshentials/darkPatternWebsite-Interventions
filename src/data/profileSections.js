const slugify = (value) =>
  value
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const makeDetail = (sectionTitle, itemTitle) => ({
  heading: itemTitle,
  summary: `This is a placeholder page for ${itemTitle.toLowerCase()} under ${sectionTitle.toLowerCase()}.`,
  description:
    'This area is included to mirror a realistic account-management flow during the study. The controls and details shown here are intentionally non-functional.',
  panels: [
    {
      title: 'Current Status',
      rows: [
        { label: 'Page type', value: 'Dummy account page' },
        { label: 'Availability', value: 'Available' },
        { label: 'Mode', value: 'View only' },
      ],
    },
    {
      title: 'Overview',
      rows: [
        { label: 'Section', value: sectionTitle },
        { label: 'Setting', value: itemTitle },
        { label: 'Note', value: 'This page is populated with placeholder content only.' },
      ],
    },
  ],
  highlights: [
    `Review the current placeholder settings for ${itemTitle.toLowerCase()}.`,
    'See how this page fits into the account information experience.',
  ],
});

export const profileSections = [
  {
    title: 'Digital content and devices',
    items: [
      { title: 'Apps and more' },
      { title: 'Content Library' },
      { title: 'Devices' },
      { title: "Digital gifts you've received" },
      { title: 'Digital and device forum' },
    ],
  },
  {
    title: 'Email alerts, messages, and ads',
    items: [
      {
        title: 'Advertising preferences',
        summary: 'Manage the kinds of promotional content shown across browsing, shopping, and account experiences.',
        description:
          'This placeholder page shows how an advertising preferences area could appear in the account flow. The selections below are dummy values and do not update anything.',
        panels: [
          {
            title: 'Ad Personalization',
            rows: [
              { label: 'Personalized product ads', value: 'Enabled' },
              { label: 'Recently viewed reminders', value: 'Enabled' },
              { label: 'Seasonal campaign ads', value: 'Limited' },
            ],
          },
          {
            title: 'Ad Channels',
            rows: [
              { label: 'Homepage banners', value: 'Shown occasionally' },
              { label: 'Search result promotions', value: 'Enabled' },
              { label: 'Third-party ad sharing', value: 'Disabled' },
            ],
          },
        ],
      },
      {
        title: 'Communication preferences',
        summary: 'Review the dummy email contact settings associated with order updates, offers, and account messages.',
        description:
          'This page mirrors a communication preferences centre with sample delivery settings and placeholder consent choices.',
        panels: [
          {
            title: 'Email Delivery',
            rows: [
              { label: 'Order updates', value: 'Immediate' },
              { label: 'Promotional emails', value: 'Weekly digest' },
              { label: 'Membership reminders', value: 'Enabled' },
            ],
          },
          {
            title: 'Account Notices',
            rows: [
              { label: 'Security notifications', value: 'Always send' },
              { label: 'Research participation notices', value: 'Enabled' },
              { label: 'Product review reminders', value: 'Monthly' },
            ],
          },
        ],
      },
      {
        title: 'SMS alert preferences',
        summary: 'View sample SMS settings for delivery updates, payment notices, and limited-time reminders.',
        description:
          'This placeholder page presents a non-functional SMS settings overview consistent with the rest of the account experience.',
        panels: [
          {
            title: 'Text Message Alerts',
            rows: [
              { label: 'Delivery alerts', value: 'Enabled' },
              { label: 'Payment confirmations', value: 'Enabled' },
              { label: 'Promotional text messages', value: 'Disabled' },
            ],
          },
          {
            title: 'Preferred Timing',
            rows: [
              { label: 'Quiet hours', value: '10:00 PM - 8:00 AM' },
              { label: 'Marketing frequency', value: 'No marketing texts' },
              { label: 'Verification messages', value: 'Priority delivery' },
            ],
          },
        ],
      },
      {
        title: 'Message Centre',
        summary: 'Browse a dummy inbox of account notices, order updates, and promotional announcements.',
        description:
          'The entries below are placeholders intended to simulate a message centre without adding any extra navigation inside the page.',
        panels: [
          {
            title: 'Recent Messages',
            rows: [
              { label: 'Today', value: 'Your latest order update is ready to view' },
              { label: 'Yesterday', value: 'A payment method reminder was sent to your email' },
              { label: 'This week', value: 'New product picks are available in your feed' },
            ],
          },
          {
            title: 'Inbox Summary',
            rows: [
              { label: 'Unread messages', value: '3' },
              { label: 'Saved notices', value: '5' },
              { label: 'Promotional updates', value: '2 active' },
            ],
          },
        ],
      },
      {
        title: 'Smart shopping notifications',
        summary: 'See placeholder notification settings for price drops, restocks, and shopping reminders.',
        description:
          'This dummy page represents notification controls for shopping activity while keeping the experience visually consistent with the account area.',
        panels: [
          {
            title: 'Shopping Alerts',
            rows: [
              { label: 'Price drop alerts', value: 'Enabled' },
              { label: 'Back-in-stock notices', value: 'Enabled' },
              { label: 'Cart reminders', value: 'Enabled' },
            ],
          },
          {
            title: 'Notification Style',
            rows: [
              { label: 'Mobile push', value: 'Enabled' },
              { label: 'Email summary', value: 'Daily roundup' },
              { label: 'In-app notices', value: 'High priority only' },
            ],
          },
        ],
      },
    ],
  },
  {
    title: 'More ways to pay',
    items: [
      { title: 'Default purchase settings' },
      { title: 'Wallet settings' },
      { title: 'Coupons' },
    ],
  },
  {
    title: 'Ordering and shopping preferences',
    items: [
      {
        title: 'Leave packaging feedback',
        summary: 'Review sample packaging feedback preferences for delivery presentation and shipment quality.',
        description:
          'This dummy page mirrors a packaging feedback area where customers could review past delivery packaging responses and preferences.',
        panels: [
          {
            title: 'Feedback Summary',
            rows: [
              { label: 'Recent rating', value: 'Mostly satisfied' },
              { label: 'Reusable packaging preference', value: 'Preferred when available' },
              { label: 'Excess packaging reports', value: '1 in the last 90 days' },
            ],
          },
          {
            title: 'Delivery Notes',
            rows: [
              { label: 'Fragile-item packaging', value: 'Extra protection requested' },
              { label: 'Eco-friendly packaging', value: 'Enabled' },
              { label: 'Photo-on-delivery packaging review', value: 'Not requested' },
            ],
          },
        ],
      },
      {
        title: 'Lists',
        summary: 'See placeholder list information for saved shopping lists and recurring planning lists.',
        description:
          'This page shows dummy saved-list content intended to resemble a normal account list-management screen without linking anywhere else.',
        panels: [
          {
            title: 'Saved Lists',
            rows: [
              { label: 'Work essentials', value: '6 items' },
              { label: 'Home office upgrades', value: '4 items' },
              { label: 'Wishlist', value: '11 items' },
            ],
          },
          {
            title: 'List Preferences',
            rows: [
              { label: 'Default privacy', value: 'Private' },
              { label: 'List sharing', value: 'Disabled' },
              { label: 'Restock reminders', value: 'Enabled' },
            ],
          },
        ],
      },
      {
        title: 'Manage saved IDs',
        summary: 'View placeholder identity documents and verification settings associated with the account.',
        description:
          'This dummy page represents a saved identification management screen with example records only.',
        panels: [
          {
            title: 'Saved Identification',
            rows: [
              { label: 'Primary ID type', value: 'Student ID' },
              { label: 'Verification status', value: 'Verified' },
              { label: 'Last updated', value: '2 months ago' },
            ],
          },
          {
            title: 'Security Controls',
            rows: [
              { label: 'ID reuse for verification', value: 'Allowed for checkout checks' },
              { label: 'Manual review required', value: 'No' },
              { label: 'Document visibility', value: 'Account owner only' },
            ],
          },
        ],
      },
      {
        title: 'Your shopping preferences',
        summary: 'Browse dummy shopping defaults for recommendations, delivery speed, and item presentation.',
        description:
          'This placeholder page simulates personal shopping preference controls while staying consistent with the account area design.',
        panels: [
          {
            title: 'Shopping Defaults',
            rows: [
              { label: 'Default sort preference', value: 'Recommended first' },
              { label: 'Preferred delivery speed', value: 'Standard shipping' },
              { label: 'Hide out-of-stock items', value: 'Disabled' },
            ],
          },
          {
            title: 'Browsing Experience',
            rows: [
              { label: 'Show product recommendations', value: 'Enabled' },
              { label: 'Quick buy prompts', value: 'Enabled' },
              { label: 'Recently viewed history', value: 'Visible' },
            ],
          },
        ],
      },
      {
        title: 'Your content',
        summary: 'Review placeholder digital content records, saved downloads, and access preferences.',
        description:
          'This dummy page stands in for a content-management area and displays non-functional sample information only.',
        panels: [
          {
            title: 'Content Library Summary',
            rows: [
              { label: 'Saved downloads', value: '8 items' },
              { label: 'Purchased digital guides', value: '3 items' },
              { label: 'Cloud-stored receipts', value: 'Available' },
            ],
          },
          {
            title: 'Access Preferences',
            rows: [
              { label: 'Offline access', value: 'Enabled' },
              { label: 'Auto-archive receipts', value: 'Enabled' },
              { label: 'Shared household access', value: 'Disabled' },
            ],
          },
        ],
      },
      {
        title: 'Language settings',
        summary: 'See dummy language and regional display preferences for the account experience.',
        description:
          'This placeholder page presents sample language settings and format choices in a simple, non-functional account view.',
        panels: [
          {
            title: 'Display Language',
            rows: [
              { label: 'Primary language', value: 'English (India)' },
              { label: 'Secondary suggestion language', value: 'Hindi' },
              { label: 'Translation prompts', value: 'Enabled' },
            ],
          },
          {
            title: 'Regional Format',
            rows: [
              { label: 'Currency display', value: 'INR (₹)' },
              { label: 'Date format', value: 'DD/MM/YYYY' },
              { label: 'Measurement units', value: 'Metric' },
            ],
          },
        ],
      },
      {
        title: 'Recalls and product safety alerts',
        summary: 'View sample safety-alert settings and placeholder recall notifications for purchased products.',
        description:
          'This dummy page simulates a safety alert centre with informational placeholder content and no extra actions.',
        panels: [
          {
            title: 'Alert Preferences',
            rows: [
              { label: 'Email recall alerts', value: 'Enabled' },
              { label: 'SMS safety notices', value: 'Enabled' },
              { label: 'In-app product warnings', value: 'Enabled' },
            ],
          },
          {
            title: 'Recent Safety Notices',
            rows: [
              { label: 'Portable charger notice', value: 'No action needed' },
              { label: 'Adapter safety review', value: 'Monitoring only' },
              { label: 'Appliance recall history', value: 'None recorded' },
            ],
          },
        ],
      },
    ],
  },
  {
    title: 'Other accounts',
    items: [
      { title: 'Account linking' },
      { title: 'Seller account' },
      { title: 'Cloud service portal' },
    ],
  },
  {
    title: 'Shopping programs and rentals',
    items: [
      {
        title: 'Household sharing',
        summary: 'Review placeholder household-sharing settings for shared benefits, deliveries, and account access.',
        description:
          'This dummy page represents a household-sharing dashboard with example membership and sharing details only.',
        panels: [
          {
            title: 'Household Overview',
            rows: [
              { label: 'Shared adults', value: '2 members' },
              { label: 'Child profiles', value: '1 active profile' },
              { label: 'Shared delivery benefits', value: 'Enabled' },
            ],
          },
          {
            title: 'Access Preferences',
            rows: [
              { label: 'Shared payment methods', value: 'Disabled' },
              { label: 'Content sharing', value: 'Enabled' },
              { label: 'Purchase approval for child profiles', value: 'Required' },
            ],
          },
        ],
      },
      {
        title: 'Subscribe & Save',
        summary: 'See placeholder recurring-delivery settings for repeat household and tech purchases.',
        description:
          'This page mirrors a subscription delivery management area with sample recurring-order information and savings details.',
        panels: [
          {
            title: 'Active Deliveries',
            rows: [
              { label: 'Recurring items', value: '3 subscriptions' },
              { label: 'Next scheduled delivery', value: '15 May 2026' },
              { label: 'Current savings estimate', value: '₹420 this month' },
            ],
          },
          {
            title: 'Delivery Preferences',
            rows: [
              { label: 'Preferred frequency', value: 'Every 30 days' },
              { label: 'Consolidated shipments', value: 'Enabled' },
              { label: 'Reminder before renewal', value: '3 days before dispatch' },
            ],
          },
        ],
      },
      {
        title: "Kids' store by age",
        summary: 'Browse placeholder shopping preferences for age-based recommendations and child-friendly browsing.',
        description:
          'This dummy page simulates an age-filtered kids store settings view with sample recommendation and safety preferences.',
        panels: [
          {
            title: 'Age Filters',
            rows: [
              { label: 'Primary age range', value: '8-12 years' },
              { label: 'Educational content priority', value: 'Enabled' },
              { label: 'Teen recommendations', value: 'Hidden' },
            ],
          },
          {
            title: 'Browsing Safeguards',
            rows: [
              { label: 'Purchase approval required', value: 'Yes' },
              { label: 'Mature product filtering', value: 'Strict' },
              { label: 'Gift suggestion emails', value: 'Monthly' },
            ],
          },
        ],
      },
    ],
  },
  {
    title: 'Subscriptions',
    items: [
      { title: 'Email' },
      { title: 'Memberships & subscriptions' },
      { title: 'Manage Subscription' },
    ],
  },
  {
    title: 'Manage your data',
    items: [
      {
        title: 'Request your data',
        summary: 'Review placeholder export settings for account records, order history, and activity summaries.',
        description:
          'This dummy page represents a data export request area with sample request details and delivery preferences.',
        panels: [
          {
            title: 'Export Request Status',
            rows: [
              { label: 'Latest request', value: 'No active requests' },
              { label: 'Preferred delivery format', value: 'ZIP archive' },
              { label: 'Included categories', value: 'Orders, profile, and preferences' },
            ],
          },
          {
            title: 'Request Preferences',
            rows: [
              { label: 'Delivery method', value: 'Secure download link' },
              { label: 'Retention period', value: '7 days after generation' },
              { label: 'Identity verification', value: 'Required before release' },
            ],
          },
        ],
      },
      {
        title: 'Manage app data access',
        summary: 'See placeholder access settings for connected apps, permissions, and approved account integrations.',
        description:
          'This page mirrors an app data access screen with dummy permission states and sample connected-service records.',
        panels: [
          {
            title: 'Connected Services',
            rows: [
              { label: 'Mobile app access', value: 'Active' },
              { label: 'Saved device sessions', value: '3 recognized devices' },
              { label: 'Third-party integrations', value: '1 approved connection' },
            ],
          },
          {
            title: 'Permission Controls',
            rows: [
              { label: 'Profile data sharing', value: 'Limited access' },
              { label: 'Purchase history access', value: 'Disabled for third parties' },
              { label: 'Notification permission sync', value: 'Enabled' },
            ],
          },
        ],
      },
      {
        title: 'Close your account',
        summary: 'Review placeholder account-closure information, prerequisites, and data-retention reminders.',
        description:
          'This dummy page is designed to resemble an account closure summary view with non-functional example status information.',
        panels: [
          {
            title: 'Closure Checklist',
            rows: [
              { label: 'Open orders', value: 'None pending' },
              { label: 'Membership status', value: 'Active' },
              { label: 'Download data before closing', value: 'Recommended' },
            ],
          },
          {
            title: 'Account Impact Summary',
            rows: [
              { label: 'Saved preferences', value: 'Would be removed after closure' },
              { label: 'Reward balance', value: 'Would no longer be accessible' },
              { label: 'Reactivation option', value: 'Not guaranteed after deletion' },
            ],
          },
        ],
      },
      {
        title: 'Privacy notice',
        summary: 'Read a placeholder overview of privacy practices, data categories, and account protections.',
        description:
          'This dummy privacy notice page presents example summaries for how personal data may be processed within the account ecosystem.',
        panels: [
          {
            title: 'Privacy Overview',
            rows: [
              { label: 'Personal data categories', value: 'Account, order, and device activity' },
              { label: 'Primary usage', value: 'Service delivery and account support' },
              { label: 'Notice version', value: 'Sample version 1.0' },
            ],
          },
          {
            title: 'Protection Summary',
            rows: [
              { label: 'Data access controls', value: 'Account-authenticated only' },
              { label: 'Retention guidance', value: 'Varies by service type' },
              { label: 'Communication preference support', value: 'Available in account settings' },
            ],
          },
        ],
      },
    ],
  },
].map((section) => {
  const sectionSlug = slugify(section.title);

  return {
    ...section,
    slug: sectionSlug,
    items: section.items.map((item) => {
      const itemSlug = slugify(item.title);
      return {
        ...item,
        slug: itemSlug,
        href: `/profile/${sectionSlug}/${itemSlug}`,
        ...makeDetail(section.title, item.title),
      };
    }),
  };
});

export const profilePageLookup = profileSections.reduce((lookup, section) => {
  lookup[section.slug] = {
    title: section.title,
    items: section.items.reduce((itemLookup, item) => {
      itemLookup[item.slug] = item;
      return itemLookup;
    }, {}),
  };
  return lookup;
}, {});

