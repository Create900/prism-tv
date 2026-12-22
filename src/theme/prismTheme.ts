import { StyleSheet, ViewStyle } from 'react-native';

/**
 * Obsidian Bento & Titanium Design Tokens
 * Pure OLED black (#000000), modular Bento surfaces (#0D0E12, #16181F),
 * warm Desert Titanium (#D4AF7A) accent, and crisp white (#FFFFFF) typography.
 */
export const PRISM_COLORS = {
  // Pure OLED & Obsidian Bento Surfaces
  oledBlack: '#000000',
  bentoBase: '#0D0E12',
  bentoElevated: '#16181F',
  bentoPressed: '#1E2029',

  // Legacy aliases mapped cleanly to Obsidian Bento
  prismVoid: '#0D0E12',
  prismSurface: '#0D0E12',
  prismElevated: '#16181F',

  // Desert Titanium Accent
  titanium: '#D4AF7A',
  titaniumBright: '#E7C896',
  titaniumMuted: 'rgba(212, 175, 122, 0.14)',
  titaniumBorder: 'rgba(212, 175, 122, 0.34)',

  // High-Contrast Text & Icons
  textPrimary: '#FFFFFF',
  textSecondary: 'rgba(255, 255, 255, 0.74)',
  textMuted: 'rgba(255, 255, 255, 0.48)',
  iconActive: '#D4AF7A',
  iconInactive: 'rgba(255, 255, 255, 0.56)',

  // Hairline Bento Borders
  bentoBorder: 'rgba(255, 255, 255, 0.08)',
  bentoBorderStrong: 'rgba(255, 255, 255, 0.16)',
  crystalBorder: 'rgba(255, 255, 255, 0.09)',
  crystalBorderTop: 'rgba(255, 255, 255, 0.14)',
  crystalBorderLeft: 'rgba(255, 255, 255, 0.1)',
  crystalBorderSubtle: 'rgba(255, 255, 255, 0.06)',

  // Semantic Status
  liveRed: '#EF4444',
  emeraldOk: '#30D158',
  warmAmber: '#D4AF7A',
  rubyCrimson: '#EF4444',
  iceBlue: '#D4AF7A',
  goldStar: '#D4AF7A',
} as const;

export const BENTO_CARD_STYLE: ViewStyle = {
  backgroundColor: PRISM_COLORS.bentoBase,
  borderRadius: 20,
  borderWidth: 1,
  borderColor: PRISM_COLORS.bentoBorder,
};

export const BENTO_ELEVATED_STYLE: ViewStyle = {
  backgroundColor: PRISM_COLORS.bentoElevated,
  borderRadius: 16,
  borderWidth: 1,
  borderColor: PRISM_COLORS.bentoBorder,
};

export const PRISM_CRYSTAL_FACET_BORDER: ViewStyle = {
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: PRISM_COLORS.bentoBorder,
};

export const PRISM_CARD_STYLE: ViewStyle = BENTO_CARD_STYLE;
