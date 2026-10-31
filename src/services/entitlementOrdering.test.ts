import { describe, expect, it } from "vitest";
import {
  hasEffectiveAccess,
  selectNewerEntitlement,
} from "./entitlementOrdering";

const entitlement = (overrides: Record<string, unknown> = {}) => ({
  isPro: true,
  state: "verified",
  productId: "com.dtyler.loanwisp.pro.annual",
  signedDateTimestampMs: 100,
  effectiveExpirationTimestampMs: 1_000,
  transactionId: "10",
  sourceSessionId: "test-session",
  revision: 1,
  ...overrides,
});

describe("entitlement ordering", () => {
  it("rejects an older async result", () => {
    const current = entitlement({ signedDateTimestampMs: 200, transactionId: "20" });
    expect(selectNewerEntitlement(current, entitlement())).toBe(current);
  });

  it("lets revocation and expiry win at equal ordering", () => {
    expect(
      selectNewerEntitlement(entitlement(), entitlement({ isPro: false, state: "revoked" })),
    ).toMatchObject({ isPro: false, state: "revoked" });
    expect(
      selectNewerEntitlement(entitlement(), entitlement({ isPro: false, state: "expired" })),
    ).toMatchObject({ isPro: false, state: "expired" });
  });

  it("uses revision to reject a stale response for the same transaction", () => {
    const current = entitlement({ revision: 4 });
    expect(selectNewerEntitlement(current, entitlement({ revision: 3 }))).toBe(current);
  });

  it("never lets a higher revision resurrect older signed access", () => {
    const revoked = entitlement({
      isPro: false,
      state: "revoked",
      signedDateTimestampMs: 300,
      revision: 4,
    });
    const staleAccess = entitlement({ signedDateTimestampMs: 200, revision: 5 });
    expect(selectNewerEntitlement(revoked, staleAccess)).toBe(revoked);
  });

  it("bounds effective access even when a boundary refresh fails", () => {
    expect(hasEffectiveAccess(entitlement(), 999)).toBe(true);
    expect(hasEffectiveAccess(entitlement(), 1_000)).toBe(false);
  });
});