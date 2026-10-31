Pod::Spec.new do |s|
  s.name           = 'LoanWispStoreKit'
  s.version        = '1.0.0'
  s.summary        = 'LoanWisp StoreKit 2 bridge'
  s.description    = 'Local StoreKit 2 annual auto-renewable subscription entitlement module.'
  s.author         = 'LoanWisp'
  s.homepage       = 'https://example.com'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.{h,m,mm,swift}'
  s.resource_bundles = { 'LoanWispStoreKitPrivacy' => ['PrivacyInfo.xcprivacy'] }
  s.swift_version  = '5.9'
end
