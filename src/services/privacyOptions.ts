export type PrivacyOptionsState = { required: boolean; available: boolean };
const state: PrivacyOptionsState = { required: false, available: false };
export const privacyOptions = {
  getState: () => state,
  subscribe(listener: (state: PrivacyOptionsState) => void) {
    listener(state);
    return () => undefined;
  },
  async refresh() {
    return state;
  },
  async show() {
    throw new Error("Privacy choices are unavailable in this build.");
  },
  updateFromConsent(_info?: unknown) {
    return state;
  },
};
