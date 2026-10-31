# Loanwell

An iPhone-first, local-only mortgage and loan calculator built with Expo, React Native, and TypeScript.

## Run
```bash
npm install
npm start
npm run web
```

## Verify
```bash
npm test
npm run typecheck
npm run lint
npm run build:web
```

The pure engine lives in `src/engine/loan.ts`; it amortizes in integer cents and makes a final partial payment. The web export is for Linux verification. Native iOS StoreKit integration is scaffolded in `modules/loanwell-storekit` but must be compiled and device-tested on macOS/Xcode or EAS before release. See `CONFIGURATION.md`.
