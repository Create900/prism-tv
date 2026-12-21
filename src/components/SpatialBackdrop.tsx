import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

export function SpatialBackdrop() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#08090F' }]} />
      <LinearGradient
        colors={['rgba(225, 95, 65, 0.28)', 'rgba(56, 139, 253, 0.20)', 'rgba(8, 9, 15, 0)']}
        locations={[0, 0.45, 0.85]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.95, y: 0.55 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={['rgba(8, 9, 15, 0)', 'rgba(16, 185, 129, 0.16)']}
        locations={[0.55, 1]}
        start={{ x: 0.5, y: 0.4 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}
