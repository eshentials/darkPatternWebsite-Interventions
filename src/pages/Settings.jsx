import React from 'react';

const settingCards = [
  { title: 'Your Orders', description: 'Track, return, or buy things again', icon: '📦' },
  { title: 'Login & Security', description: 'Edit login, name, and mobile number', icon: '🔐' },
  { title: 'Prime', description: 'View benefits and payment settings', icon: '💎' },
  { title: 'Your Addresses', description: 'Edit addresses for orders and gifts', icon: '📍' },
  { title: 'Business Account', description: 'Sign up to save more with business pricing', icon: '🏢' },
  { title: 'Payment Options', description: 'Edit or add payment methods', icon: '💳' },
  { title: 'Wallet Balance', description: 'Add money to your balance', icon: '👛' },
  { title: 'Contact Us', description: 'Reach support by phone or chat', icon: '🎧' },
];

const Settings = () => {
  return (
    <div className="min-h-screen bg-bgAlt">
      <section className="section-block">
        <div className="site-container max-w-5xl">
          <h1 className="text-4xl font-semibold text-textMain mb-8">Your Account</h1>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {settingCards.map((card) => (
              <div key={card.title} className="card-premium card-premium-hover p-6 min-h-[150px]">
                <div className="flex items-start gap-4">
                  <div className="h-12 w-12 rounded-full bg-accentLight text-primary flex items-center justify-center text-2xl">
                    {card.icon}
                  </div>
                  <div>
                    <h2 className="text-2xl font-semibold text-textMain">{card.title}</h2>
                    <p className="mt-2 text-sm text-textBody leading-relaxed">{card.description}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

export default Settings;
