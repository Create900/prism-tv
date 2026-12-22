import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

/**
 * Dark Prism & Spectral Crystal OLED Backdrop:
 * - Pure #000000 OLED canvas
 * - Subtle diagonal white incident beam from top-left
 * - Delicate warm amber, ruby, and ice-blue edge refraction fading into pure black
 */
export function SpatialBackdrop() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }]} />

      {/* Subtle incident white light beam from top-left */}
      <LinearGradient
        colors={[
          'rgba(255, 255, 255, 0.055)',
          'rgba(255, 255, 255, 0.015)',
          'rgba(0, 0, 0, 0)',
        ]}
        locations={[0, 0.24, 0.58]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.72, y: 0.42 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Refined spectral refraction: warm amber -> ruby -> ice crystal */}
      <LinearGradient
        colors={[
          'rgba(0, 0, 0, 0)',
          'rgba(245, 158, 11, 0.065)',
          'rgba(225, 29, 72, 0.055)',
          'rgba(56, 189, 248, 0.075)',
          'rgba(0, 0, 0, 0)',
        ]}
        locations={[0.08, 0.32, 0.52, 0.72, 0.96]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 1, y: 0.48 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Subtle ice-blue & dark prism bottom edge glow */}
      <LinearGradient
        colors={['rgba(0, 0, 0, 0)', 'rgba(56, 189, 248, 0.045)', 'rgba(9, 9, 13, 0.35)']}
        locations={[0.55, 0.85, 1]}
        start={{ x: 0.5, y: 0.35 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}
