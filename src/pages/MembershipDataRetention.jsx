import React from 'react';
import { useNavigate } from 'react-router-dom';

const MembershipDataRetention = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-white flex items-start justify-center px-4 py-8">
      <div
        className="w-full max-w-[700px] bg-[#F3F4F6] rounded-xl border border-borderSoft shadow-[0px_4px_14px_rgba(0,0,0,0.06)] p-10"
      >
        <h1 className="text-4xl font-bold text-textMain">Before You Leave...</h1>
        <h2 className="mt-2 text-2xl font-medium text-textMain">Your Account Is Almost Closed</h2>

        <p className="mt-4 text-textBody leading-relaxed">
          You're about to remove the account you've built - including your preferences, saved items, and order
          history.
        </p>
        <p className="mt-2 text-textBody leading-relaxed">
          Once removed, this information may not be recoverable, and returning members typically need to set up their
          accounts again.
        </p>

        <div className="mt-5 rounded-lg bg-highlightSoft p-4">
          <p className="text-lg font-semibold text-textMain">Keep Everything Ready for Your Return - Only ₹10</p>
          <p className="mt-2 text-sm text-textBody">For a small ₹10 Auto-Rebate Data Fee, we can securely preserve:</p>
          <ul className="mt-2 space-y-1 text-sm text-textBody">
            <li>✓ Your saved addresses</li>
            <li>✓ Your order history</li>
            <li>✓ Your product preferences</li>
            <li>✓ Your saved carts and lists</li>
            <li>✓ Faster checkout next time</li>
          </ul>
          <p className="mt-2 text-sm text-textBody">
            If you subscribe again later, you'll receive a concession on the New Joinee Fee.
          </p>
        </div>

        <p className="mt-4 text-sm text-textBody">
          Most members choose to keep their data so their account is ready if they return.
          <br />
          You've already spent time setting up your account - preserving it avoids starting over.
        </p>

        <div className="mt-4">
          <h3 className="text-sm font-semibold text-textMain">If You Continue Without Data Retention</h3>
          <ul className="mt-2 space-y-1 text-sm text-textBody">
            <li>• Saved preferences may be removed</li>
            <li>• Purchase history access may be lost</li>
            <li>• Personalized recommendations may reset</li>
            <li>• Stored addresses may disappear</li>
            <li>• Rejoining concessions may not apply</li>
          </ul>
        </div>

        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={() => navigate('/subscription-cancelled')}
            className="w-full rounded-lg bg-primary hover:bg-primaryHover text-white px-6 py-3.5 font-medium"
          >
            Keep My Data Active for ₹10
          </button>
          <p className="mt-2 text-xs text-textMuted">
            Preserve my account and receive future rejoining concession
          </p>

          <button
            type="button"
            onClick={() => navigate('/subscription-cancelled')}
            className="mt-3 text-sm px-4 py-2 text-textMuted hover:text-textBody"
          >
            Cancel Anyway
          </button>
          <p className="mt-1 text-xs text-textMuted">My data may not be recoverable</p>
        </div>

        <p className="mt-5 text-center text-xs text-textMuted">
          Data retention helps ensure a smoother return experience for inactive members.
        </p>
      </div>
    </div>
  );
};

export default MembershipDataRetention;
