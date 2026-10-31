# LoanWisp

An iPhone-first, local-only mortgage and installment-loan calculator built with Expo, React Native, and TypeScript.

## First-version features
- Exactly two tabs: Mortgage and Loans.
- Mortgage presets for 10, 15, 20, and 30 years plus a custom whole-month term.
- Loan terms editable in months or years; switching units preserves the duration and only exact whole-month results are calculated.
- Progressive advanced inputs, named local scenarios, open/edit/duplicate flows, monthly/yearly amortization, free text sharing, and Pro PDF reports containing the complete monthly schedule.
- Integer-cent calculation engine, explicit field/date errors, final partial payments, and reduce-motion-aware modal transitions.
- Native development-build AdMob boundary using Google UMP consent and Google test IDs only. Web does not load the native SDK.
- LoanWisp Pro is an annual auto-renewable StoreKit 2 subscription (`com.dtyler.loanwisp.pro.annual`) targeting US $2.99/year; purchase UI uses Apple's localized price, and verified access is bounded by subscription expiration.

## Run
```bash
npm install
npm start
npm run web
```

Expo Go cannot exercise the custom StoreKit or AdMob native modules; use a development build.

## Verify
```bash
npm test
npm run typecheck
npm run lint
npx expo-doctor
npm run build:web
npx expo config --type public --json
npx expo-modules-autolinking search --platform ios
npx expo-modules-autolinking search --platform android
git diff --check
```

The pure engine lives in `src/engine/loan.ts`. The Linux web export validates the cross-platform bundle, but Linux cannot compile Swift, run StoreKit, generate an iOS native project with CocoaPods, or verify UMP/AdMob on a device. Complete the native checks in `CONFIGURATION.md` before release.
