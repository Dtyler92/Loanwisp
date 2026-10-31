import React from 'react';
import { Text, View } from 'react-native';

/** Web never imports or initializes the native SDK. */
export default function AdBanner({ eligible }: { eligible: boolean }) {
  if (!eligible) return null;
  return <View accessibilityLabel="Native test advertisement unavailable on web" style={{ minHeight: 58, alignItems: 'center', justifyContent: 'center', opacity: .65 }}><Text style={{ fontSize: 11 }}>TEST ADS RUN ONLY IN NATIVE DEVELOPMENT BUILDS</Text></View>;
}
