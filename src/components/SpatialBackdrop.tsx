import React from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Pure OLED #000000 Canvas.
 * Color comes strictly from movie posters, series artwork, and channel logos.
 */
export function SpatialBackdrop() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }]} />
    </View>
  );
}
