import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLogger } from '../context/LoggingContext';
import { useIntervention } from '../context/InterventionContext';
import { ObstructionInterventions, useHoverDwell } from '../components/Interventions';
import { TIME_THRESHOLDS } from '../data/interventionConfig';

const MembershipPausePrompt = () => {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [autoReactivate, setAutoReactivate] = useState(true);
  const { logEvent } = useLogger();
  const { checkHoverPause } = useIntervention();
  const pauseHover = useHoverDwell(() => checkHoverPause('Pause membership'), TIME_THRESHOLDS.T4.hoverDwellMs);

  const handleContinue = (event) => {
    event.preventDefault();
    logEvent('T4', 'cancel_flow_step', null, 'membership-pause-prompt-submit', {
      step: 'pause_prompt',
      auto_reactivate_kept: autoReactivate,
    });
    navigate('/data-retention-offer');
  };

  return (
    <div className="min-h-screen bg-bgAlt py-8">
      <div className="site-container max-w-2xl">
        <div className="card-premium p-6 md:p-8">
          <h1 className="text-2xl font-semibold text-textMain mb-2">Confirm cancellation request</h1>
          <p className="text-sm text-textBody mb-6">
            For security, type your password again to continue.
          </p>
          <ObstructionInterventions placement="pause-prompt" />

          <form onSubmit={handleContinue} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-textMain mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="input-premium w-full"
                placeholder="Enter your password"
              />
            </div>

            <label
              className="flex items-start gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2"
              data-aoi-id="dp-obstruction-auto-reactivate"
              data-pattern-type="obstruction"
            >
              <input
                type="checkbox"
                checked={autoReactivate}
                onChange={(e) => setAutoReactivate(e.target.checked)}
                className="mt-1 h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#94A3B8] accent-[#94A3B8]"
              />
              <span className="text-xs text-[#94A3B8]">
                Automatically activate my membership after 7 days
              </span>
            </label>

            <div className="pt-2">
              <button
                type="submit"
                className="btn-primary text-sm"
                data-aoi-id="dp-obstruction-pause-button"
                data-pattern-type="obstruction"
                {...pauseHover}
              >
                Pause membership
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default MembershipPausePrompt;
