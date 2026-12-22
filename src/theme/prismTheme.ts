import { StyleSheet, ViewStyle } from 'react-native';

/**
 * Dark Prism & Spectral Crystal design tokens
 * Inspired by the PrismTV icon: pure OLED black, diamond-cut crystal edges,
 * crisp white incident beam, and refined amber / ruby / ice-blue refraction.
 */
export const PRISM_COLORS = {
  // Pure OLED & Deep Prism Surfaces
  oledBlack: '#000000',
  prismVoid: '#09090D',
  prismSurface: '#111218',
  prismElevated: '#161822',

  // High-Contrast Text & Icons (never dull gray)
  textPrimary: '#FFFFFF',
  textSecondary: 'rgba(255, 255, 255, 0.78)',
  textMuted: 'rgba(255, 255, 255, 0.56)',
  iconActive: '#FFFFFF',
  iconInactive: 'rgba(255, 255, 255, 0.68)',

  // Specular Crystal Borders (diamond-cut facet reflection)
  crystalBorder: 'rgba(255, 255, 255, 0.16)',
  crystalBorderTop: 'rgba(255, 255, 255, 0.24)',
  crystalBorderLeft: 'rgba(255, 255, 255, 0.16)',
  crystalBorderSubtle: 'rgba(255, 255, 255, 0.08)',

  // Spectral Refraction Accents (Icon-matched)
  whiteBeam: '#FFFFFF',
  warmAmber: '#F59E0B',
  rubyCrimson: '#E11D48',
  iceBlue: '#38BDF8',
  emeraldOk: '#30D158',
  goldStar: '#FFD60A',
} as const;

export const PRISM_SPECTRUM_GRADIENT = [
  '#FFFFFF',
  '#F59E0B',
  '#E11D48',
  '#38BDF8',
] as const;

export const PRISM_CRYSTAL_FACET_BORDER: ViewStyle = {
  borderWidth: StyleSheet.hairlineWidth,
  borderTopColor: PRISM_COLORS.crystalBorderTop,
  borderLeftColor: PRISM_COLORS.crystalBorderLeft,
  borderRightColor: PRISM_COLORS.crystalBorderSubtle,
  borderBottomColor: PRISM_COLORS.crystalBorderSubtle,
};

export const PRISM_CARD_STYLE: ViewStyle = {
  backgroundColor: PRISM_COLORS.prismVoid,
  borderWidth: 0.75,
  borderTopColor: PRISM_COLORS.crystalBorderTop,
  borderLeftColor: PRISM_COLORS.crystalBorder,
  borderRightColor: PRISM_COLORS.crystalBorderSubtle,
  borderBottomColor: PRISM_COLORS.crystalBorderSubtle,
};
