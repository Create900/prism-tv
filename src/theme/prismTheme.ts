import { StyleSheet, ViewStyle } from 'react-native';

/**
 * PrismTV — Native iOS 26 OLED Design Tokens (Synced with Stitch Design System)
 * Pure OLED black (#000000), tonal graphite surfaces (#161618, #1C1C1E, #2C2C2E),
 * crisp white (#FFFFFF) primary actions, and authentic iOS semantic accents.
 */
export const PRISM_COLORS = {
  // Pure OLED & Tonal Graphite Surfaces
  oledBlack: '#000000',
  surfaceCard: '#161618',
  bentoBase: '#161618',
  bentoElevated: '#1C1C1E',
  bentoPressed: '#2C2C2E',

  // Aliases
  prismVoid: '#000000',
  prismSurface: '#161618',
  prismElevated: '#1C1C1E',

  // Primary Accent
  titanium: '#FFFFFF',
  titaniumBright: '#FFFFFF',
  titaniumMuted: 'rgba(255, 255, 255, 0.14)',
  titaniumBorder: 'rgba(255, 255, 255, 0.20)',

  // High-Contrast Text & Icons
  textPrimary: '#FFFFFF',
  textSecondary: '#8E8E93',
  textMuted: 'rgba(142, 142, 147, 0.72)',
  iconActive: '#FFFFFF',
  iconInactive: '#8E8E93',

  // Hairline Dividers & Liquid Glass Rims
  bentoBorder: 'rgba(255, 255, 255, 0.12)',
  bentoBorderStrong: 'rgba(255, 255, 255, 0.20)',
  crystalBorder: 'rgba(255, 255, 255, 0.16)',
  crystalBorderTop: 'rgba(255, 255, 255, 0.22)',
  crystalBorderLeft: 'rgba(255, 255, 255, 0.14)',
  crystalBorderSubtle: 'rgba(255, 255, 255, 0.08)',

  // iOS System Semantic Accents
  liveRed: '#FF3B30',
  iosBlue: '#0A84FF',
  iosGreen: '#30D158',
  iosIndigo: '#5E5CE6',
  emeraldOk: '#30D158',
  warmAmber: '#FFFFFF',
  rubyCrimson: '#FF3B30',
  iceBlue: '#0A84FF',
  goldStar: '#FFFFFF',
} as const;

export const BENTO_CARD_STYLE: ViewStyle = {
  backgroundColor: PRISM_COLORS.surfaceCard,
  borderRadius: 12,
};

export const BENTO_ELEVATED_STYLE: ViewStyle = {
  backgroundColor: PRISM_COLORS.bentoElevated,
  borderRadius: 12,
};

export const PRISM_CRYSTAL_FACET_BORDER: ViewStyle = {
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: PRISM_COLORS.crystalBorder,
};

export const PRISM_CARD_STYLE: ViewStyle = BENTO_CARD_STYLE;
