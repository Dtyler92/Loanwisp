import React from 'react';

/** Type-safe fallback; Metro selects .native or .web at bundle time. */
export default function AdBanner(_: { eligible: boolean }): React.ReactNode { return null; }
