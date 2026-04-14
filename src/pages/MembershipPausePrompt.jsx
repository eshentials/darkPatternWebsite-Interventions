import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const MembershipPausePrompt = () => {
  const navigate = useNavigate();
  const { markMembershipPending } = useAuth();
  const [password, setPassword] = useState('');
  const [autoReactivate, setAutoReactivate] = useState(true);

  useEffect(() => {
    markMembershipPending();
  }, [markMembershipPending]);

  const handleContinue = (event) => {
    event.preventDefault();
    markMembershipPending();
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

            <label className="flex items-start gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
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
              <button type="submit" className="btn-primary text-sm">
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
