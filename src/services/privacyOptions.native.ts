import {
  AdsConsent,
  AdsConsentInfo,
  AdsConsentPrivacyOptionsRequirementStatus,
} from "react-native-google-mobile-ads";

export type PrivacyOptionsState = { required: boolean; available: boolean };
type Listener = (state: PrivacyOptionsState) => void;
let state: PrivacyOptionsState = { required: false, available: false };
const listeners = new Set<Listener>();
const publish = (info: AdsConsentInfo) => {
  state = {
    required:
      info.privacyOptionsRequirementStatus ===
      AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
    available:
      info.privacyOptionsRequirementStatus ===
        AdsConsentPrivacyOptionsRequirementStatus.REQUIRED &&
      info.isConsentFormAvailable,
  };
  listeners.forEach((listener) => listener(state));
  return state;
};

export const privacyOptions = {
  getState: () => state,
  subscribe(listener: Listener) {
    listeners.add(listener);
    listener(state);
    return () => listeners.delete(listener);
  },
  updateFromConsent: publish,
  async refresh() {
    return publish(
      await AdsConsent.requestInfoUpdate({ tagForUnderAgeOfConsent: false }),
    );
  },
  async show() {
    return publish(await AdsConsent.showPrivacyOptionsForm());
  },
};
