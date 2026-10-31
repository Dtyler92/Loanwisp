import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import mobileAds, { AdsConsent, BannerAd, BannerAdSize, TestIds } from 'react-native-google-mobile-ads';

type Props = { eligible: boolean };

/** Native-only UMP + AdMob boundary. It accepts no calculator or financial data. */
export default function AdBanner({ eligible }: Props) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    if (!eligible) { setReady(false); return () => { active = false; }; }
    void (async () => {
      try {
        const consent = await AdsConsent.gatherConsent({ tagForUnderAgeOfConsent: false });
        if (!active || !consent.canRequestAds) return;
        await mobileAds().initialize();
        if (active) setReady(true);
      } catch { if (active) setReady(false); }
    })();
    return () => { active = false; };
  }, [eligible]);
  if (!eligible || !ready) return null;
  return <View accessibilityLabel="Test advertisement" style={{ minHeight: 60, alignItems: 'center', justifyContent: 'center' }}><BannerAd unitId={TestIds.ADAPTIVE_BANNER} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} requestOptions={{ requestNonPersonalizedAdsOnly: true }}/></View>;
}
