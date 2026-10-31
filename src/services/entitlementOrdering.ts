export type OrderedEntitlement = {
  isPro: boolean;
  state: string;
  productId: string;
  signedDateTimestampMs?: number | null;
  effectiveExpirationTimestampMs?: number | null;
  transactionId?: string | null;
  sourceSessionId?: string | null;
  revision?: number | null;
};

export function hasEffectiveAccess(
  entitlement: OrderedEntitlement,
  now = Date.now(),
): boolean {
  return (
    entitlement.isPro &&
    Boolean(entitlement.effectiveExpirationTimestampMs) &&
    entitlement.effectiveExpirationTimestampMs! > now
  );
}

const transientStates = new Set(["loading", "pending", "cancelled"]);
const denialPriority: Record<string, number> = {
  revoked: 6,
  expired: 5,
  billingRetry: 4,
  unverified: 3,
  wrongProductType: 2,
  error: 1,
};

const compareNumber = (left?: number | null, right?: number | null) =>
  Math.sign((left || 0) - (right || 0));

/**
 * Selects the only entitlement result allowed to update app feature gates.
 * Same-process revisions defeat stale async responses; signed StoreKit ordering
 * works across launches. A denial wins ties so refunds cannot be resurrected.
 */
export function selectNewerEntitlement<T extends OrderedEntitlement>(
  current: T,
  candidate: T,
): T {
  if (candidate.productId !== current.productId) return current;

  const currentSigned = current.signedDateTimestampMs || 0;
  const candidateSigned = candidate.signedDateTimestampMs || 0;
  if (transientStates.has(candidate.state) && currentSigned) return current;

  const signedComparison = compareNumber(candidateSigned, currentSigned);
  if (signedComparison) return signedComparison > 0 ? candidate : current;

  if (
    current.sourceSessionId &&
    current.sourceSessionId === candidate.sourceSessionId &&
    current.revision != null &&
    candidate.revision != null &&
    current.revision !== candidate.revision
  ) {
    return candidate.revision > current.revision ? candidate : current;
  }

  const candidateDenial = candidate.isPro ? 0 : denialPriority[candidate.state] || 0;
  const currentDenial = current.isPro ? 0 : denialPriority[current.state] || 0;
  if (candidateDenial !== currentDenial)
    return candidateDenial > currentDenial ? candidate : current;

  const candidateBoundary = candidate.effectiveExpirationTimestampMs || 0;
  const currentBoundary = current.effectiveExpirationTimestampMs || 0;
  if (candidateBoundary !== currentBoundary)
    return candidateBoundary > currentBoundary ? candidate : current;

  if (candidate.transactionId && current.transactionId) {
    const transactionComparison = candidate.transactionId.localeCompare(
      current.transactionId,
      undefined,
      { numeric: true },
    );
    if (transactionComparison) return transactionComparison > 0 ? candidate : current;
  }

  return candidate;
}
