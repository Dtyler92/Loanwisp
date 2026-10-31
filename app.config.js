/* global module, process */

const SAMPLE_ANDROID_APP_ID = "ca-app-pub-3940256099942544~3347511713";
const SAMPLE_IOS_APP_ID = "ca-app-pub-3940256099942544~1458002511";
const PRO_PRODUCT_ID = "com.dtyler.loanwisp.pro.annual";
if (
  process.env.EXPO_PUBLIC_PRO_PRODUCT_ID &&
  process.env.EXPO_PUBLIC_PRO_PRODUCT_ID !== PRO_PRODUCT_ID
) {
  throw new Error(
    `EXPO_PUBLIC_PRO_PRODUCT_ID must be the canonical ${PRO_PRODUCT_ID}`,
  );
}
const TERMS_URL =
  process.env.EXPO_PUBLIC_TERMS_URL || "https://example.com/loanwisp/terms";
const isProduction =
  process.env.EAS_BUILD_PROFILE === "production" ||
  process.env.EXPO_PUBLIC_BUILD_PROFILE === "production";
const requiredProductionIds = {
  EXPO_PUBLIC_ADMOB_ANDROID_APP_ID:
    process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID,
  EXPO_PUBLIC_ADMOB_IOS_APP_ID: process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID,
  EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID:
    process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID,
  EXPO_PUBLIC_ADMOB_IOS_BANNER_ID:
    process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER_ID,
};
const isPlaceholder = (value) =>
  !value || /3940256099942544|example|placeholder|your[-_.]?/i.test(value);
if (isProduction) {
  const invalid = Object.entries(requiredProductionIds)
    .filter(([, value]) => isPlaceholder(value))
    .map(([key]) => key);
  if (invalid.length)
    throw new Error(
      `Production AdMob configuration is missing or contains test/placeholders: ${invalid.join(", ")}`,
    );
}

module.exports = ({ config }) => ({
  ...config,
  plugins: [
    "expo-sharing",
    [
      "react-native-google-mobile-ads",
      {
        androidAppId: isProduction
          ? requiredProductionIds.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID
          : SAMPLE_ANDROID_APP_ID,
        iosAppId: isProduction
          ? requiredProductionIds.EXPO_PUBLIC_ADMOB_IOS_APP_ID
          : SAMPLE_IOS_APP_ID,
        delayAppMeasurementInit: true,
      },
    ],
  ],
  extra: {
    ...config.extra,
    buildProfile: isProduction ? "production" : "development",
    admobConfiguration: isProduction ? "environment" : "google-samples",
    proProductId: PRO_PRODUCT_ID,
    subscriptionTarget: "$2.99/year",
    termsUrl: TERMS_URL,
  },
});
