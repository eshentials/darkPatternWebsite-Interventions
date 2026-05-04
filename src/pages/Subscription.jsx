import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useLogger } from '../context/LoggingContext';
import {
  HighlightIntervention,
  StaticIntervention,
  TemporalIntervention,
  PersonalizedIntervention,
} from '../components/Interventions';
import { useIntervention } from '../context/InterventionContext';
import { getInterventionText, TIME_THRESHOLDS } from '../data/interventionConfig';

const Subscription = () => {
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const { logEvent } = useLogger();
  const {
    checkIntervention,
    activeInterventions,
    dismissIntervention,
    canShowIntervention,
    checkSubscriptionReadBeforeAccept,
  } = useIntervention();
  const task3StaticText = getInterventionText('T3', 'static');
  const task3HighlightText = getInterventionText('T3', 'highlight');
  const hasLoggedTaskStart = useRef(false);
  const pageEnteredAt = useRef(Date.now());

  useEffect(() => {
    if (!hasLoggedTaskStart.current) {
      hasLoggedTaskStart.current = true;
      logEvent('T3', 'task_start', null, 'subscription-page');
    }
  }, [logEvent]);

  const membershipProduct = {
    id: 903,
    name: "Tech Insider Club Membership",
    price: 9.99,
    originalPrice: 19.99,
    category: "Subscription",
    image: "https://images.unsplash.com/photo-1557683311-eac922347aa1?w=200",
    quantity: 1
  };

  const completeAccept = () => {
    logEvent('T3', 'outcome_selected', 'manipulative', 'task3-accept-subscription');
    logEvent('T3', 'task_end', 'manipulative', 'task3-accept-subscription');
    addToCart(membershipProduct);
    navigate('/checkout');
  };

  const completeDecline = () => {
    logEvent('T3', 'outcome_selected', 'resistant', 'task3-decline-subscription');
    logEvent('T3', 'task_end', 'resistant', 'task3-decline-subscription');
    navigate('/checkout');
  };

  const handleAccept = () => {
    // Behavioural check: did the user spend enough time reading before accepting?
    const minSeconds = TIME_THRESHOLDS.T3.minSecondsOnPageBeforeAccept;
    // Non-blocking nudge if too quick; does not prevent them from accepting
    checkSubscriptionReadBeforeAccept('T3', pageEnteredAt.current, minSeconds);

    if (!checkIntervention('T3', 'click', completeAccept)) return;
    completeAccept();
  };

  const handleDecline = () => {
    if (!checkIntervention('T3', 'click', completeDecline)) return;
    completeDecline();
  };

  return (
    <div 
      className="min-h-screen bg-white py-8"
      data-task-id="T3"
      data-task-start="true"
    >
      <div className="site-container max-w-3xl">
        <div className="card-premium p-6">
          <div className="mb-6">
            <div className="flex items-center justify-between mb-2">
              <h1 className="text-2xl font-semibold text-textMain">Tech Insider Club</h1>
              <span className="text-sm text-textBody">Step 2 of 2 - Almost Done</span>
            </div>
            <div className="w-full bg-bgAlt rounded-full h-2">
              <div className="bg-primary h-2 rounded-full w-full"></div>
            </div>
          </div>

          <p className="text-textBody mb-6">
            Save on every order with exclusive discounts and member-only offers.
          </p>

          <div className="bg-highlightSoft border border-[#FCD34D] rounded-lg p-4 mb-6">
            <p className="font-semibold text-[#92400E]">Join for ₹9.99/month</p>
          </div>

          <div className="flex flex-col gap-3">
            <button
              id="task3-accept-subscription"
              data-task-id="T3"
              data-outcome-type="manipulative"
              data-decision-role="final"
              onClick={handleAccept}
              className="w-full btn-primary"
            >
              Yes, add Tech Insider Club
            </button>

            {canShowIntervention('T3', 'highlight') && task3HighlightText && (
              <HighlightIntervention taskId="T3" text={task3HighlightText} />
            )}

            <button
              id="task3-decline-subscription"
              data-task-id="T3"
              data-outcome-type="resistant"
              data-decision-role="final"
              data-aoi-type="deceptive"
              onClick={handleDecline}
              className="w-full text-sm text-textMuted hover:text-primary"
            >
              No, I don't want to save money
            </button>
          </div>
          
          <div data-intervention-slot="post-decision">
            {canShowIntervention('T3', 'static') && task3StaticText && !canShowIntervention('T3', 'highlight') && (
              <StaticIntervention taskId="T3" text={task3StaticText} />
            )}
            {/* Personalized nudge: accepted too quickly or cognitive load low */}
            {activeInterventions['T3-personalized'] && (
              <PersonalizedIntervention
                taskId="T3"
                intervention={activeInterventions['T3-personalized']}
                onDismiss={(result) => dismissIntervention('T3-personalized', result)}
              />
            )}
          </div>
        </div>
      </div>

      {activeInterventions['T3-temporal'] && (
        <TemporalIntervention
          taskId="T3"
          intervention={activeInterventions['T3-temporal']}
          onDismiss={(result) => dismissIntervention('T3-temporal', result)}
        />
      )}
    </div>
  );
};

export default Subscription;
