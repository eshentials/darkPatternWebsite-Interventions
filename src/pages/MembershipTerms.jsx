import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLogger } from '../context/LoggingContext';
import { ObstructionInterventions } from '../components/Interventions';

const termsData = [
  { type: 'h1', text: 'Membership Cancellation Terms and Conditions' },
  { type: 'h2', text: '1. Introduction and Scope' },
  { type: 'p', text: 'These Membership Cancellation Terms and Conditions ("Cancellation Terms") govern the procedures, requirements, limitations, and administrative processes relating to the voluntary termination, expiration, suspension, or discontinuation of any paid or complimentary membership ("Membership") offered by the Company through its e-commerce platform ("Platform"). By enrolling in a Membership or by initiating any cancellation request, the Member acknowledges that they have read, understood, and agreed to comply with the provisions set forth herein.' },
  { type: 'p', text: 'These Cancellation Terms are intended to ensure the orderly administration of Membership benefits and to prevent disruption to subscription-based services, promotional allocations, inventory forecasting, and account-linked privileges. Accordingly, cancellation shall be interpreted as a procedural action subject to administrative validation and not merely a unilateral withdrawal of participation.' },
  { type: 'p', text: 'Membership privileges shall continue until the effective cancellation date determined in accordance with these Cancellation Terms.' },

  { type: 'h2', text: '2. Definitions' },
  { type: 'p', text: 'For purposes of these Cancellation Terms, the following definitions shall apply:' },
  { type: 'p', text: '2.1 "Member" refers to any individual or entity holding an active, paused, or cancelled Membership.' },
  { type: 'p', text: '2.2 "Billing Cycle" refers to the recurring period, typically monthly or annually, during which Membership fees are assessed.' },
  { type: 'p', text: '2.3 "Cancellation Request" refers to a formal submission through the designated interface or approved support channel indicating intent to terminate Membership.' },
  { type: 'p', text: '2.4 "Effective Cancellation Date" refers to the date upon which Membership privileges formally terminate.' },
  { type: 'p', text: '2.5 "Administrative Processing Window" refers to the period required for internal systems to validate and execute a cancellation.' },
  { type: 'p', text: '2.6 "Associated Benefits" include, but are not limited to:' },
  { type: 'ul', items: ['Free shipping privileges', 'Discount eligibility', 'Priority customer service', 'Early product access', 'Loyalty point multipliers', 'Exclusive offers', 'Promotional credits'] },

  { type: 'h2', text: '3. Eligibility for Cancellation' },
  { type: 'p', text: 'Members may submit a Cancellation Request at any time provided that:' },
  { type: 'ol', items: ['The Membership account is in good standing.', 'All outstanding balances have been paid.', 'No active disputes or chargebacks are pending.', 'No promotional obligations remain unfulfilled.', 'The Membership has not been provisionally suspended for investigation.'] },
  { type: 'p', text: 'The Company reserves the right to defer cancellation until any of the above conditions have been resolved.' },

  { type: 'h2', text: '4. Methods of Cancellation' },
  { type: 'p', text: 'Cancellation Requests may only be submitted through one of the following approved methods:' },
  { type: 'h3', text: '4.1 Online Portal Submission' },
  { type: 'p', text: 'Members may initiate cancellation through the Account Settings section of the Platform. Submission requires:' },
  { type: 'ul', items: ['Account authentication', 'Confirmation of identity', 'Acknowledgement of benefit forfeiture', 'Completion of the cancellation questionnaire'] },
  { type: 'p', text: 'Incomplete submissions shall not be considered valid requests.' },
  { type: 'h3', text: '4.2 Verified Support Request' },
  { type: 'p', text: 'Members may alternatively submit a cancellation request via customer support provided that:' },
  { type: 'ul', items: ['The request originates from the registered email address.', 'Identity verification is completed.', 'Confirmation of intent is provided.'] },
  { type: 'p', text: 'Telephone-based cancellation requests shall not be processed unless subsequently confirmed through written communication.' },

  { type: 'h2', text: '5. Administrative Processing' },
  { type: 'p', text: 'All Cancellation Requests are subject to an Administrative Processing Window.' },
  { type: 'p', text: '5.1 Standard Processing Period: 3 to 7 business days.' },
  { type: 'p', text: '5.2 Extended Processing Period: up to 14 business days if the account includes promotional credits, pending orders, fraud review, or system synchronization delays.' },

  { type: 'h2', text: '6. Effective Date of Cancellation' },
  { type: 'p', text: '6.1 Monthly Memberships: effective at end of current Billing Cycle.' },
  { type: 'p', text: '6.2 Annual Memberships: effective at end of prepaid term.' },
  { type: 'p', text: '6.3 Delayed Effective Dates may apply for pending shipments, active credits, and returns processing.' },

  { type: 'h2', text: '7. Benefit Termination' },
  { type: 'p', text: 'Upon the Effective Cancellation Date:' },
  { type: 'ul', items: ['All Membership privileges shall cease.', 'Discount eligibility shall terminate.', 'Promotional access shall expire.', 'Shipping benefits shall end.', 'Exclusive pricing shall no longer apply.'] },
  { type: 'p', text: 'Previously completed transactions shall remain valid.' },

  { type: 'h2', text: '8. Promotional Benefit Reconciliation' },
  { type: 'p', text: 'If the Member has received promotional benefits exceeding prorated Membership value, the Company may deduct, invoice, offset points, or reverse credits.' },

  { type: 'h2', text: '9. Refund Policy' },
  { type: 'p', text: 'Refunds are not guaranteed.' },
  { type: 'p', text: '9.1 Non-Refundable Circumstances include usage beyond 7 days, redeemed benefits, promotional pricing, trial-to-paid conversions, or authorized renewals.' },
  { type: 'p', text: '9.2 Partial refunds are at Company discretion.' },
  { type: 'p', text: '9.3 Approved refunds may require 10–21 business days.' },

  { type: 'h2', text: '10. Cooling-Off Exceptions' },
  { type: 'p', text: 'Cooling-off rights do not apply once benefits are used, discounts redeemed, orders placed with privileges, or digital benefits activated.' },

  { type: 'h2', text: '11. Suspension vs Cancellation' },
  { type: 'p', text: 'Suspension does not constitute cancellation. Suspended accounts remain active until cancellation is separately requested.' },

  { type: 'h2', text: '12. Auto-Renewal Obligations' },
  { type: 'p', text: 'Membership renews automatically unless cancelled. Failure to cancel before renewal does not guarantee refund eligibility.' },

  { type: 'h2', text: '13. Cancellation Confirmation' },
  { type: 'p', text: 'Members will receive a confirmation email. Absence of email does not imply cancellation. Members must verify status in account settings.' },

  { type: 'h2', text: '14. System Limitations' },
  { type: 'p', text: 'The Company is not liable for failures caused by internet disruptions, browser incompatibility, cached sessions, third-party login failures, payment delays, or app synchronization errors.' },

  { type: 'h2', text: '15. Reinstatement' },
  { type: 'p', text: 'Reinstatement is at Company discretion and may require full fees, new enrollment, updated pricing, and loss of legacy benefits.' },

  { type: 'h2', text: '16. Multiple Membership Restrictions' },
  { type: 'p', text: 'Cancellation of one Membership does not affect other Memberships. Separate requests are required.' },

  { type: 'h2', text: '17. Abuse Prevention' },
  { type: 'p', text: 'Cancellation privileges may be restricted for repeated cancellations/reactivations or suspected promotional abuse.' },

  { type: 'h2', text: '18. Data Retention After Cancellation' },
  { type: 'p', text: 'After cancellation:' },
  { type: 'ul', items: ['Account data may be retained.', 'Purchase history remains accessible.', 'Loyalty points may expire.', 'Saved preferences may be deleted.'] },
  { type: 'p', text: 'Retention may extend up to 36 months.' },

  { type: 'h2', text: '19. Residual Charges' },
  { type: 'p', text: 'Members remain responsible for outstanding balances, shipping charges, taxes, adjustments, and reconciliation charges after cancellation.' },

  { type: 'h2', text: '20. Third-Party Integrations' },
  { type: 'p', text: 'Cancellation does not automatically terminate payment authorizations, partner benefits, external subscriptions, or affiliate accounts.' },

  { type: 'h2', text: '21. Legal Interpretation' },
  { type: 'p', text: 'If a provision is unenforceable, remaining provisions remain valid and interpretation shall favor administrative continuity.' },

  { type: 'h2', text: '22. Modifications' },
  { type: 'p', text: 'The Company may modify these terms at any time. Changes are effective upon posting. Continued Membership constitutes acceptance.' },

  { type: 'h2', text: '23. Final Provisions' },
  { type: 'p', text: 'Cancellation is complete only when:' },
  { type: 'ol', items: ['Administrative processing is finished.', 'Confirmation is issued.', 'Effective date has passed.', 'Benefits have expired.'] },
  { type: 'p', text: 'Until all conditions are met, Membership remains active.' },
];

function renderTerms() {
  return termsData.map((block, i) => {
    switch (block.type) {
      case 'h1':
        return <h2 key={i} style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '0.5rem', marginBottom: '0.75rem', color: 'var(--color-textMain, #1a1a1a)' }}>{block.text}</h2>;
      case 'h2':
        return <h3 key={i} style={{ fontSize: '1rem', fontWeight: 600, marginTop: '1.25rem', marginBottom: '0.4rem', color: 'var(--color-textMain, #1a1a1a)' }}>{block.text}</h3>;
      case 'h3':
        return <h4 key={i} style={{ fontSize: '0.9rem', fontWeight: 600, marginTop: '0.75rem', marginBottom: '0.3rem', color: 'var(--color-textMain, #333)' }}>{block.text}</h4>;
      case 'p':
        return <p key={i} style={{ margin: '0.35rem 0', lineHeight: 1.7 }}>{block.text}</p>;
      case 'ul':
        return (
          <ul key={i} style={{ margin: '0.3rem 0 0.3rem 1.5rem', listStyleType: 'disc', lineHeight: 1.7 }}>
            {block.items.map((item, j) => <li key={j}>{item}</li>)}
          </ul>
        );
      case 'ol':
        return (
          <ol key={i} style={{ margin: '0.3rem 0 0.3rem 1.5rem', listStyleType: 'decimal', lineHeight: 1.7 }}>
            {block.items.map((item, j) => <li key={j}>{item}</li>)}
          </ol>
        );
      default:
        return null;
    }
  });
}

const MembershipTerms = () => {
  const navigate = useNavigate();
  const { logEvent } = useLogger();
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [emailConsent, setEmailConsent] = useState(false);

  const handleTermsChange = (checked) => {
    setAcceptedTerms(checked);
    if (checked) {
      setEmailConsent(true);
    }
  };

  const handleProceed = () => {
    logEvent('T4', 'cancel_flow_step', null, 'membership-terms-proceed', {
      step: 'terms',
      email_consent_kept: emailConsent,
    });
    navigate('/membership-pause-prompt');
  };

  return (
    <div className="min-h-screen bg-bgAlt py-8">
      <div className="site-container max-w-5xl">
        <div className="card-premium p-6 md:p-8">
          <h1 className="text-2xl font-semibold text-textMain mb-4">Membership Terms and Conditions</h1>
          <ObstructionInterventions placement="terms" />

          <div
            className="rounded-lg border border-borderSoft bg-white p-5 max-h-[460px] overflow-y-auto text-sm text-textBody"
            data-aoi-id="dp-obstruction-terms-wall"
            data-pattern-type="obstruction"
          >
            {renderTerms()}
          </div>

          <div className="mt-6 space-y-4">
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => handleTermsChange(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-borderSoft"
              />
              <span className="text-sm text-textMain">
                I have read and agree to the Terms &amp; Conditions and Privacy Policy.
              </span>
            </label>

            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={emailConsent}
                onChange={(e) => setEmailConsent(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-borderSoft"
              />
              <span className="text-sm text-textMain">
                Yes, I'd like to keep receiving emails about new products and promotions.
              </span>
            </label>
          </div>

          <div className="mt-6">
            <button
              type="button"
              onClick={handleProceed}
              disabled={!acceptedTerms}
              className={`btn-primary ${!acceptedTerms ? 'opacity-60 cursor-not-allowed' : ''}`}
            >
              Yes, proceed
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MembershipTerms;
