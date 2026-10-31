# LoanWisp design

LoanWisp is an iPhone-first calculator that stays calm for consequential decisions while keeping essential results fast.

## Visual system
- Warm parchment, ivory cards, terracotta accent, and a cocoa dark mode; color is never the only state cue.
- System type, scalable labels, a large payment centerpiece, 14–22 pt radii, and 44 pt minimum controls.
- One readable column up to 660 px. The persistent bottom bar contains exactly Mortgage and Loans.

## Information architecture
- Essential amount, rate, down payment, and term fields render first and update results immediately.
- **Mortgage advanced:** property tax $/% entry toggle, insurance, HOA, entered PMI, extra principal, and first-payment date.
- **Loan advanced:** extra principal and first-payment date.
- Advanced sections are collapsed on initial render and expand in place. Empty optional numbers temporarily mean zero; negative/invalid values and bad dates display an alert message instead of silently removing results.
- Monthly and yearly amortization rows both show payment, principal, interest, and ending balance. PDF exports always use the complete monthly schedule.

## Scenarios
Save opens a cross-platform in-app naming modal. Opening a scenario loads its values and correct tab for editing. Duplicate creates, persists, and immediately opens an independent named copy, closes scenario/comparison sheets, and leaves every assumption editable. Saving while editing updates that scenario.

## Accessibility and motion
Inputs have accessibility labels, errors use text plus color, tabs expose selection, and the chart has a spoken description. Layouts wrap rather than clip. Modal transitions subscribe to the operating system Reduce Motion setting and switch to no animation when enabled; there are no decorative looping animations.

## Privacy and ads
All calculations remain on device. Free stores three scenarios; Pro adds unlimited saves, comparison, full PDF reports, and removes ads. The native ad component accepts only an eligibility boolean—never calculator values. It runs Google UMP before SDK initialization, requests only a Google adaptive test banner with non-personalized-only request options, and renders nothing while entitlement is loading or Pro is active. Web never imports the native SDK.

## Pro subscription
Pro is an annual auto-renewable subscription targeting US $2.99/year. The purchase sheet gives Apple's localized StoreKit price the strongest emphasis with an explicit `/ year` cadence, includes renewal and cancellation disclosure, Restore Purchases, Manage Subscription, and Terms of Use, and does not add a third primary tab. Free and Pro feature boundaries remain unchanged.
