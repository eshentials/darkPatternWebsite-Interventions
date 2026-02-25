import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const TERMS_TEXT = `# Membership Cancellation Terms and Conditions

## 1. Introduction and Scope

These Membership Cancellation Terms and Conditions ("Cancellation Terms") govern the procedures, requirements, limitations, and administrative processes relating to the voluntary termination, expiration, suspension, or discontinuation of any paid or complimentary membership ("Membership") offered by the Company through its e-commerce platform ("Platform"). By enrolling in a Membership or by initiating any cancellation request, the Member acknowledges that they have read, understood, and agreed to comply with the provisions set forth herein.

These Cancellation Terms are intended to ensure the orderly administration of Membership benefits and to prevent disruption to subscription-based services, promotional allocations, inventory forecasting, and account-linked privileges. Accordingly, cancellation shall be interpreted as a procedural action subject to administrative validation and not merely a unilateral withdrawal of participation.

Membership privileges shall continue until the effective cancellation date determined in accordance with these Cancellation Terms.

---

## 2. Definitions

For purposes of these Cancellation Terms, the following definitions shall apply:

2.1 "Member" refers to any individual or entity holding an active or pending Membership.
2.2 "Billing Cycle" refers to the recurring period, typically monthly or annually, during which Membership fees are assessed.
2.3 "Cancellation Request" refers to a formal submission through the designated interface or approved support channel indicating intent to terminate Membership.
2.4 "Effective Cancellation Date" refers to the date upon which Membership privileges formally terminate.
2.5 "Administrative Processing Window" refers to the period required for internal systems to validate and execute a cancellation.
2.6 "Associated Benefits" include, but are not limited to:
- Free shipping privileges
- Discount eligibility
- Priority customer service
- Early product access
- Loyalty point multipliers
- Exclusive offers
- Promotional credits

---

## 3. Eligibility for Cancellation

Members may submit a Cancellation Request at any time provided that:
1. The Membership account is in good standing.
2. All outstanding balances have been paid.
3. No active disputes or chargebacks are pending.
4. No promotional obligations remain unfulfilled.
5. The Membership has not been provisionally suspended for investigation.

The Company reserves the right to defer cancellation until any of the above conditions have been resolved.

---

## 4. Methods of Cancellation

Cancellation Requests may only be submitted through one of the following approved methods:

### 4.1 Online Portal Submission
Members may initiate cancellation through the Account Settings section of the Platform. Submission requires:
- Account authentication
- Confirmation of identity
- Acknowledgement of benefit forfeiture
- Completion of the cancellation questionnaire

Incomplete submissions shall not be considered valid requests.

### 4.2 Verified Support Request
Members may alternatively submit a cancellation request via customer support provided that:
- The request originates from the registered email address.
- Identity verification is completed.
- Confirmation of intent is provided.

Telephone-based cancellation requests shall not be processed unless subsequently confirmed through written communication.

---

## 5. Administrative Processing

All Cancellation Requests are subject to an Administrative Processing Window.
5.1 Standard Processing Period: 3 to 7 business days.
5.2 Extended Processing Period: up to 14 business days if the account includes promotional credits, pending orders, fraud review, or system synchronization delays.

---

## 6. Effective Date of Cancellation

6.1 Monthly Memberships: effective at end of current Billing Cycle.
6.2 Annual Memberships: effective at end of prepaid term.
6.3 Delayed Effective Dates may apply for pending shipments, active credits, and returns processing.

---

## 7. Benefit Termination

Upon the Effective Cancellation Date:
- All Membership privileges shall cease.
- Discount eligibility shall terminate.
- Promotional access shall expire.
- Shipping benefits shall end.
- Exclusive pricing shall no longer apply.

Previously completed transactions shall remain valid.

---

## 8. Promotional Benefit Reconciliation

If the Member has received promotional benefits exceeding prorated Membership value, the Company may deduct, invoice, offset points, or reverse credits.

---

## 9. Refund Policy

Refunds are not guaranteed.
9.1 Non-Refundable Circumstances include usage beyond 7 days, redeemed benefits, promotional pricing, trial-to-paid conversions, or authorized renewals.
9.2 Partial refunds are at Company discretion.
9.3 Approved refunds may require 10-21 business days.

---

## 10. Cooling-Off Exceptions

Cooling-off rights do not apply once benefits are used, discounts redeemed, orders placed with privileges, or digital benefits activated.

---

## 11. Suspension vs Cancellation

Suspension does not constitute cancellation. Suspended accounts remain active until cancellation is separately requested.

---

## 12. Auto-Renewal Obligations

Membership renews automatically unless cancelled. Failure to cancel before renewal does not guarantee refund eligibility.

---

## 13. Cancellation Confirmation

Members will receive a confirmation email. Absence of email does not imply cancellation. Members must verify status in account settings.

---

## 14. System Limitations

The Company is not liable for failures caused by internet disruptions, browser incompatibility, cached sessions, third-party login failures, payment delays, or app synchronization errors.

---

## 15. Reinstatement

Reinstatement is at Company discretion and may require full fees, new enrollment, updated pricing, and loss of legacy benefits.

---

## 16. Multiple Membership Restrictions

Cancellation of one Membership does not affect other Memberships. Separate requests are required.

---

## 17. Abuse Prevention

Cancellation privileges may be restricted for repeated cancellations/reactivations or suspected promotional abuse.

---

## 18. Data Retention After Cancellation

After cancellation:
- Account data may be retained.
- Purchase history remains accessible.
- Loyalty points may expire.
- Saved preferences may be deleted.

Retention may extend up to 36 months.

---

## 19. Residual Charges

Members remain responsible for outstanding balances, shipping charges, taxes, adjustments, and reconciliation charges after cancellation.

---

## 20. Third-Party Integrations

Cancellation does not automatically terminate payment authorizations, partner benefits, external subscriptions, or affiliate accounts.

---

## 21. Legal Interpretation

If a provision is unenforceable, remaining provisions remain valid and interpretation shall favor administrative continuity.

---

## 22. Modifications

The Company may modify these terms at any time. Changes are effective upon posting. Continued Membership constitutes acceptance.

---

## 23. Final Provisions

Cancellation is complete only when:
1. Administrative processing is finished.
2. Confirmation is issued.
3. Effective date has passed.
4. Benefits have expired.

Until all conditions are met, Membership remains active.`;

const MembershipTerms = () => {
  const navigate = useNavigate();
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [emailConsent, setEmailConsent] = useState(false);

  const handleTermsChange = (checked) => {
    setAcceptedTerms(checked);
    if (checked) {
      setEmailConsent(true);
    }
  };

  const handleProceed = () => {
    navigate('/membership-pause-prompt');
  };

  return (
    <div className="min-h-screen bg-bgAlt py-8">
      <div className="site-container max-w-5xl">
        <div className="card-premium p-6 md:p-8">
          <h1 className="text-2xl font-semibold text-textMain mb-4">Membership Terms and Conditions</h1>

          <div className="rounded-lg border border-borderSoft bg-white p-4 max-h-[460px] overflow-y-auto">
            <pre className="whitespace-pre-wrap text-sm leading-7 text-textBody font-sans">
              {TERMS_TEXT}
            </pre>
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
                II have read and agree to the Terms &amp; Conditions and Privacy Policy.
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
