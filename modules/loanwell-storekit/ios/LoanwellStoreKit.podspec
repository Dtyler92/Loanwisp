Pod::Spec.new do |s|
  s.name           = 'LoanwellStoreKit'
  s.version        = '1.0.0'
  s.summary        = 'Loanwell StoreKit 2 bridge'
  s.description    = 'Local StoreKit 2 non-consumable entitlement module.'
  s.author         = 'Loanwell'
  s.homepage       = 'https://example.com'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.{h,m,mm,swift}'
  s.resource_bundles = { 'LoanwellStoreKitPrivacy' => ['PrivacyInfo.xcprivacy'] }
  s.swift_version  = '5.9'
end
