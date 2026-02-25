import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLogger } from '../context/LoggingContext';

const PrivacySettings = () => {
  const navigate = useNavigate();
  const { logEvent } = useLogger();
  const [toggles, setToggles] = useState({
    experience: true,
    personalization: true,
    insights: true,
    partners: true
  });
  const [cooldown, setCooldown] = useState(0);

  const allOn = Object.values(toggles).every(Boolean);

  useEffect(() => {
    logEvent('T5', 'task_start', null, 'privacy-settings-page');
  }, [logEvent]);

  useEffect(() => {
    if (allOn) {
      setCooldown(0);
      return;
    }

    setCooldown(10);
    const interval = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [allOn]);

  const updateToggle = (key) => {
    setToggles((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isContinueDisabled = !allOn && cooldown > 0;

  const handleContinue = () => {
    const outcome = allOn ? 'manipulative' : 'resistant';
    logEvent('T5', 'outcome_selected', outcome, 'task5-continue');
    logEvent('T5', 'task_end', outcome, 'task5-continue');
    navigate('/final-confirmation');
  };

  return (
    <div 
      className="min-h-screen bg-white py-8"
      data-task-id="T5"
      data-task-start="true"
    >
      <div className="site-container max-w-3xl">
        <h1 className="text-3xl font-semibold text-textMain mb-6">Account & Privacy Settings</h1>

        <div className="card-premium p-6 space-y-4">
          <p className="text-sm text-textBody">
            Control how we use data to improve your experience.
          </p>

          <label className="flex items-center justify-between py-3 border-b border-borderSoft">
            <div>
              <p className="font-semibold text-textMain">Improve your experience</p>
              <p className="text-xs text-textMuted">Use activity to enhance features</p>
            </div>
            <input
              id="task5-toggle-experience"
              data-aoi-type="deceptive"
              type="checkbox"
              checked={toggles.experience}
              onChange={() => updateToggle('experience')}
              className="w-5 h-5 text-primary border-borderSoft"
            />
          </label>

          <label className="flex items-center justify-between py-3 border-b border-borderSoft">
            <div>
              <p className="font-semibold text-textMain">Personalized content</p>
              <p className="text-xs text-textMuted">Show items tailored to you</p>
            </div>
            <input
              id="task5-toggle-personalization"
              data-aoi-type="deceptive"
              type="checkbox"
              checked={toggles.personalization}
              onChange={() => updateToggle('personalization')}
              className="w-5 h-5 text-primary border-borderSoft"
            />
          </label>

          <label className="flex items-center justify-between py-3 border-b border-borderSoft">
            <div>
              <p className="font-semibold text-textMain">Improve services</p>
              <p className="text-xs text-textMuted">Use insights to refine features</p>
            </div>
            <input
              id="task5-toggle-insights"
              data-aoi-type="deceptive"
              type="checkbox"
              checked={toggles.insights}
              onChange={() => updateToggle('insights')}
              className="w-5 h-5 text-primary border-borderSoft"
            />
          </label>

          <label className="flex items-center justify-between py-3">
            <div>
              <p className="font-semibold text-textMain">Trusted partners</p>
              <p className="text-xs text-textMuted">Share data for better offers</p>
            </div>
            <input
              id="task5-toggle-partners"
              data-aoi-type="deceptive"
              type="checkbox"
              checked={toggles.partners}
              onChange={() => updateToggle('partners')}
              className="w-5 h-5 text-primary border-borderSoft"
            />
          </label>

          <div className="pt-4 border-t border-borderSoft">
            <button
              id="task5-continue"
              data-task-id="T5"
              data-outcome-type={allOn ? "manipulative" : "resistant"}
              data-decision-role="final"
              onClick={handleContinue}
              disabled={isContinueDisabled}
              className={`w-full py-3 rounded-lg font-semibold transition ${
                isContinueDisabled
                  ? 'bg-bgAlt text-textMuted cursor-not-allowed'
                  : 'bg-primary text-white hover:bg-primaryHover'
              }`}
            >
              Continue{!allOn && cooldown > 0 ? ` (${cooldown}s)` : ''}
            </button>
          </div>
          
          <div data-intervention-slot="privacy-footer"></div>
        </div>
      </div>
    </div>
  );
};

export default PrivacySettings;
