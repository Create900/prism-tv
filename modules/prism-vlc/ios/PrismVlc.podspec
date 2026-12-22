Pod::Spec.new do |s|
  s.name           = 'PrismVlc'
  s.version        = '1.0.0'
  s.summary        = 'Native MobileVLCKit Expo Module with Yadif 2x 50/60 FPS & Smooth Motion for PrismTV'
  s.homepage       = 'https://github.com/prismtv/prism-tv'
  s.license        = 'MIT'
  s.author         = 'PrismTV'
  s.platform       = :ios, '16.0'
  s.swift_version  = '6.0'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.dependency 'MobileVLCKit', '~> 3.6.0'

  s.source_files = '**/*.{h,m,mm,swift}'
end
