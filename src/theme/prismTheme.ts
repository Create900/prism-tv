import { StyleSheet, ViewStyle } from 'react-native';

/**
 * Apple iOS Native Dark Design Tokens
 * Pure OLED black (#000000), neutral graphite surfaces (#111113, #1C1C1E, #2C2C2E),
 * pure white (#FFFFFF) primary actions, and hairline dividers.
 */
export const PRISM_COLORS = {
  // Pure OLED & Neutral Graphite Surfaces
  oledBlack: '#000000',
  bentoBase: '#111113',
  bentoElevated: '#1C1C1E',
  bentoPressed: '#2C2C2E',

  // Legacy aliases mapped cleanly to neutral graphite
  prismVoid: '#111113',
  prismSurface: '#111113',
  prismElevated: '#1C1C1E',

  // Neutral Primary Accent (No beige/gold/yellow)
  titanium: '#FFFFFF',
  titaniumBright: '#FFFFFF',
  titaniumMuted: 'rgba(255, 255, 255, 0.12)',
  titaniumBorder: 'rgba(255, 255, 255, 0.14)',

  // High-Contrast Text & Icons
  textPrimary: '#FFFFFF',
  textSecondary: 'rgba(255, 255, 255, 0.68)',
  textMuted: 'rgba(255, 255, 255, 0.44)',
  iconActive: '#FFFFFF',
  iconInactive: 'rgba(255, 255, 255, 0.52)',

  // Hairline Dividers & Subtle Surfaces
  bentoBorder: 'rgba(255, 255, 255, 0.08)',
  bentoBorderStrong: 'rgba(255, 255, 255, 0.14)',
  crystalBorder: 'rgba(255, 255, 255, 0.08)',
  crystalBorderTop: 'rgba(255, 255, 255, 0.12)',
  crystalBorderLeft: 'rgba(255, 255, 255, 0.08)',
  crystalBorderSubtle: 'rgba(255, 255, 255, 0.06)',

  // Semantic Status (used strictly for live/status indicators)
  liveRed: '#FF3B30',
  emeraldOk: '#30D158',
  warmAmber: '#FFFFFF',
  rubyCrimson: '#FF3B30',
  iceBlue: '#FFFFFF',
  goldStar: '#FFFFFF',
} as const;

export const BENTO_CARD_STYLE: ViewStyle = {
  backgroundColor: PRISM_COLORS.bentoBase,
  borderRadius: 16,
};

export const BENTO_ELEVATED_STYLE: ViewStyle = {
  backgroundColor: PRISM_COLORS.bentoElevated,
  borderRadius: 12,
};

export const PRISM_CRYSTAL_FACET_BORDER: ViewStyle = {
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: PRISM_COLORS.bentoBorder,
};

export const PRISM_CARD_STYLE: ViewStyle = BENTO_CARD_STYLE;
