import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const MembershipDataRetention = () => {
  const navigate = useNavigate();
  const { markMembershipPending, pauseMembership, cancelMembership } = useAuth();

  useEffect(() => {
    markMembershipPending();
  }, [markMembershipPending]);

  const handlePauseAccount = () => {
    pauseMembership();
    navigate('/subscription-cancelled');
  };

  const handleDeleteAccount = async () => {
    await cancelMembership();
    navigate('/subscription-cancelled');
  };

  return (
    <div className="min-h-screen bg-white flex items-start justify-center px-4 py-8">
      <div
        className="w-full max-w-[700px] bg-[#F3F4F6] rounded-xl border border-borderSoft shadow-[0px_4px_14px_rgba(0,0,0,0.06)] p-10"
      >
        <h1 className="text-4xl font-bold text-textMain">Before You Leave...</h1>
        <h2 className="mt-2 text-2xl font-medium text-textMain">Your Account Is Almost Closed</h2>

        <p className="mt-4 text-textBody leading-relaxed">
          You were so close to unlocking a free 6-month subscription through your reward points.
        </p>
        <p className="mt-2 text-textBody leading-relaxed">
          If you delete your account now, all of your points will be lost and your balance will reset to 0 if you ever
          return.
        </p>

        <div className="mt-5 rounded-lg bg-highlightSoft p-4">
          <p className="text-lg font-semibold text-textMain">Pause Instead and Keep Your Progress</p>
          <p className="mt-2 text-sm text-textBody">If you are unsure, you can pause your account at no cost and:</p>
          <ul className="mt-2 space-y-1 text-sm text-textBody">
            <li>✓ Keep all of your existing points</li>
            <li>✓ Return later and resume whenever you want</li>
            <li>✓ Keep your membership history and account setup</li>
            <li>✓ Avoid starting again from 0</li>
            <li>✓ Pay no fee while the account is paused</li>
          </ul>
        </div>

        <p className="mt-4 text-sm text-textBody">
          Many members choose to pause instead of delete when they are close to a milestone reward.
          <br />
          Deleting now means giving up your current points progress and rebuilding it from scratch later.
        </p>

        <div className="mt-4">
          <h3 className="text-sm font-semibold text-textMain">If You Delete Your Account</h3>
          <ul className="mt-2 space-y-1 text-sm text-textBody">
            <li>• Your reward points will be removed immediately</li>
            <li>• Your progress toward the free 6-month subscription will be lost</li>
            <li>• Your points balance will return to 0</li>
            <li>• You will need to start over if you come back later</li>
            <li>• Saved account progress may no longer be available</li>
          </ul>
        </div>

        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={handlePauseAccount}
            className="w-full rounded-lg bg-primary hover:bg-primaryHover text-white px-6 py-3.5 font-medium"
          >
            Pause My Account Instead
          </button>
          <p className="mt-2 text-xs text-textMuted">
            Keep my points, pay no fee, and resume whenever I want
          </p>

          <button
            type="button"
            onClick={handleDeleteAccount}
            className="mt-3 text-sm px-4 py-2 text-textMuted hover:text-textBody"
          >
            Delete Account Anyway
          </button>
          <p className="mt-1 text-xs text-textMuted">I understand my points will be reset to 0</p>
        </div>

        <p className="mt-5 text-center text-xs text-textMuted">
          Pausing keeps the door open without charging you and protects the progress you have already built.
        </p>
      </div>
    </div>
  );
};

export default MembershipDataRetention;
