/* global module, process, URL */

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
const PRIVACY_URL =
  process.env.EXPO_PUBLIC_PRIVACY_URL || "https://example.com/loanwisp/privacy";
const SUPPORT_URL =
  process.env.EXPO_PUBLIC_SUPPORT_URL || "https://example.com/loanwisp/support";
const isProduction =
  process.env.EAS_BUILD_PROFILE === "production" ||
  process.env.EXPO_PUBLIC_BUILD_PROFILE === "production";
const monetizationEnabled =
  process.env.EXPO_PUBLIC_MONETIZATION_ENABLED === "true";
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
const requiredProductionLegalUrls = {
  EXPO_PUBLIC_PRIVACY_URL: process.env.EXPO_PUBLIC_PRIVACY_URL,
  EXPO_PUBLIC_TERMS_URL: process.env.EXPO_PUBLIC_TERMS_URL,
  EXPO_PUBLIC_SUPPORT_URL: process.env.EXPO_PUBLIC_SUPPORT_URL,
};
const isInvalidLegalUrl = (value) => {
  if (isPlaceholder(value)) return true;
  try {
    return new URL(value).protocol !== "https:";
  } catch {
    return true;
  }
};
if (isProduction && monetizationEnabled) {
  const invalid = Object.entries(requiredProductionIds)
    .filter(([, value]) => isPlaceholder(value))
    .map(([key]) => key);
  if (invalid.length)
    throw new Error(
      `Production AdMob configuration is missing or contains test/placeholders: ${invalid.join(", ")}`,
    );
}
if (isProduction) {
  const invalidLegalUrls = Object.entries(requiredProductionLegalUrls)
    .filter(([, value]) => isInvalidLegalUrl(value))
    .map(([key]) => key);
  if (invalidLegalUrls.length)
    throw new Error(
      `Production legal URLs must be non-placeholder HTTPS URLs: ${invalidLegalUrls.join(", ")}`,
    );
}

module.exports = ({ config }) => ({
  ...config,
  plugins: [
    "expo-sharing",
    [
      "react-native-google-mobile-ads",
      {
        androidAppId: isProduction && monetizationEnabled
          ? requiredProductionIds.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID
          : SAMPLE_ANDROID_APP_ID,
        iosAppId: isProduction && monetizationEnabled
          ? requiredProductionIds.EXPO_PUBLIC_ADMOB_IOS_APP_ID
          : SAMPLE_IOS_APP_ID,
        delayAppMeasurementInit: true,
      },
    ],
  ],
  extra: {
    ...config.extra,
    buildProfile: isProduction ? "production" : "development",
    admobConfiguration: monetizationEnabled
      ? isProduction
        ? "environment"
        : "google-samples"
      : "disabled",
    monetizationEnabled,
    proProductId: PRO_PRODUCT_ID,
    subscriptionTarget: "$2.99/year",
    termsUrl: TERMS_URL,
    privacyUrl: PRIVACY_URL,
    supportUrl: SUPPORT_URL,
  },
});
