import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { PRISM_SPECTRUM_GRADIENT } from '@/theme/prismTheme';

interface PrismSpectrumBarProps {
  /** Progress from 0 to 1 */
  progress?: number;
  height?: number;
  style?: StyleProp<ViewStyle>;
  trackColor?: string;
}

/**
 * Thin spectral light-beam progress/accent bar:
 * white -> warm amber -> ruby -> ice blue.
 */
export function PrismSpectrumBar({
  progress = 1,
  height = 2.5,
  style,
  trackColor = 'rgba(255, 255, 255, 0.14)',
}: PrismSpectrumBarProps) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));

  return (
    <View style={[styles.track, { height, borderRadius: height, backgroundColor: trackColor }, style]}>
      <View style={[styles.fillWrap, { width: `${Math.round(clamped * 1000) / 10}%`, borderRadius: height }]}>
        <LinearGradient
          colors={[...PRISM_SPECTRUM_GRADIENT]}
          locations={[0, 0.32, 0.66, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    overflow: 'hidden',
  },
  fillWrap: {
    height: '100%',
    overflow: 'hidden',
  },
});
