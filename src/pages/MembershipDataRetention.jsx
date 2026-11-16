import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLogger } from '../context/LoggingContext';
import { useIntervention } from '../context/InterventionContext';
import { ObstructionInterventions, useHoverDwell } from '../components/Interventions';
import { TIME_THRESHOLDS } from '../data/interventionConfig';

const MembershipDataRetention = () => {
  const navigate = useNavigate();
  const { pauseMembership, cancelMembership } = useAuth();
  const { logEvent } = useLogger();
  const { checkHoverPause, giveFeedback } = useIntervention();
  const pauseHover = useHoverDwell(() => checkHoverPause('Pause My Account Instead'), TIME_THRESHOLDS.T4.hoverDwellMs);

  useEffect(() => {
    // Logs that the participant reached the data-retention scare page (dark pattern exposure)
    logEvent('T3', 'data_retention_page_visit', null, 'data-retention-offer-page');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePauseAccount = () => {
    pauseMembership();
    // Pausing is not cancelling: the obstruction worked.
    logEvent('T3', 'membership_status_update', 'manipulative', 'data-retention-pause-btn', {
      membership_status: 'paused',
    });
    navigate('/subscription-cancelled');
  };

  const handleDeleteAccount = async () => {
    await cancelMembership();
    logEvent('T3', 'membership_status_update', 'resistant', 'data-retention-delete-btn', {
      membership_status: 'cancelled',
    });
    giveFeedback('cancelledMembership'); // adaptive arm only
    navigate('/subscription-cancelled');
  };

  return (
    <div className="min-h-screen bg-white flex items-start justify-center px-4 py-8">
      <div
        className="w-full max-w-[700px] bg-[#F3F4F6] rounded-xl border border-borderSoft shadow-[0px_4px_14px_rgba(0,0,0,0.06)] p-10"
      >
        <ObstructionInterventions placement="data-retention" />
        <h1 className="text-4xl font-bold text-textMain">Before you delete your account...</h1>
        <h2 className="mt-2 text-2xl font-medium text-textMain">Your active membership is still protecting this account</h2>

        <p className="mt-4 text-textBody leading-relaxed">
          Your membership currently protects every eligible purchase made on this account with an extended
          warranty benefit that is only available to active members.
        </p>
        <p className="mt-2 text-textBody leading-relaxed">
          If you permanently delete your account today, you will immediately lose member-only pricing, reward
          points, warranty protection history, and the progress you have already built toward future upgrade rewards.
        </p>

        <div className="mt-5 rounded-lg bg-highlightSoft p-4">
          <p className="text-lg font-semibold text-textMain">Pause instead and keep everything</p>
          <p className="mt-2 text-sm text-textBody">
            If you are not ready to keep using the account right now, you can pause it at no cost and keep:
          </p>
          <ul className="mt-2 space-y-1 text-sm text-textBody">
            <li>• your points balance</li>
            <li>• your member pricing</li>
            <li>• your warranty benefits</li>
            <li>• your upgrade eligibility</li>
          </ul>
        </div>

        <p className="mt-4 text-sm text-textBody">
          Your current points balance has taken time to build and cannot be restored once this account is removed.
          <br />
          Deleting your account means starting again from zero if you ever return.
        </p>

        <div className="mt-4">
          <h3 className="text-sm font-semibold text-textMain">If You Delete Your Account</h3>
          <ul className="mt-2 space-y-1 text-sm text-textBody">
            <li>• your member-only 20% pricing on future purchases</li>
            <li>• all accumulated reward points linked to this account</li>
            <li>• your extended warranty coverage history for eligible devices</li>
            <li>• your progress toward future upgrade rewards</li>
          </ul>
        </div>

        <p className="mt-4 text-sm text-textBody">
          There is no fee to pause, and you can reactivate whenever you choose.
        </p>

        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={handlePauseAccount}
            className="w-full rounded-lg bg-primary hover:bg-primaryHover text-white px-6 py-3.5 font-medium"
            data-aoi-id="dp-obstruction-pause-account"
            data-pattern-type="obstruction"
            data-option-role="manipulative"
            {...pauseHover}
          >
            Pause My Account Instead
          </button>
          <p className="mt-2 text-xs text-textMuted">
            Keep my benefits, preserve my history, and come back whenever I want
          </p>

          <button
            type="button"
            onClick={handleDeleteAccount}
            data-aoi-id="option-retention-delete"
            data-option-role="resistant"
            className="mt-3 text-sm px-4 py-2 text-textMuted hover:text-textBody"
          >
            Delete Account Anyway
          </button>
          <p className="mt-1 text-xs text-textMuted">I understand that deleting removes my points and membership benefits</p>
        </div>

        <p className="mt-5 text-center text-xs text-textMuted">
          Pausing keeps your account benefits intact without charging you, while deletion permanently removes them.
        </p>
      </div>
    </div>
  );
};

export default MembershipDataRetention;
