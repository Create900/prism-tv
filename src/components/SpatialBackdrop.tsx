import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

/**
 * Obsidian Bento & Titanium OLED Backdrop:
 * Pure #000000 OLED canvas with a subtle top Desert Titanium ambient wash.
 */
export function SpatialBackdrop() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }]} />
      <LinearGradient
        colors={['rgba(212, 175, 122, 0.075)', 'rgba(13, 14, 18, 0.25)', 'rgba(0, 0, 0, 0)']}
        locations={[0, 0.28, 0.62]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.55 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}
