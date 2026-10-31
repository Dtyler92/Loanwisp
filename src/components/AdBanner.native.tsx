import React, { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import mobileAds, {
  AdsConsent,
  BannerAd,
  BannerAdSize,
  TestIds,
} from "react-native-google-mobile-ads";
import { privacyOptions } from "../services/privacyOptions";

type Props = { eligible: boolean };
const productionUnitId = Platform.select({
  ios: process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER_ID,
  android: process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID,
});
const bannerUnitId = __DEV__ ? TestIds.ADAPTIVE_BANNER : productionUnitId;

/** Native-only UMP + AdMob boundary. It accepts no calculator or financial data. */
export default function AdBanner({ eligible }: Props) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    if (!eligible || !bannerUnitId) {
      setReady(false);
      return () => {
        active = false;
      };
    }
    void (async () => {
      try {
        const consent = await AdsConsent.gatherConsent({
          tagForUnderAgeOfConsent: false,
        });
        privacyOptions.updateFromConsent(consent);
        if (!active || !consent.canRequestAds) return;
        await mobileAds().initialize();
        if (active) setReady(true);
      } catch {
        if (active) setReady(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [eligible]);
  if (!eligible || !ready || !bannerUnitId) return null;
  return (
    <View
      accessibilityLabel={__DEV__ ? "Test advertisement" : "Advertisement"}
      style={{ minHeight: 60, alignItems: "center", justifyContent: "center" }}
    >
      <BannerAd
        unitId={bannerUnitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={{ requestNonPersonalizedAdsOnly: true }}
      />
    </View>
  );
}
