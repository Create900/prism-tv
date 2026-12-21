import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';

interface LiquidGlassSurfaceProps {
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  variant?: 'regular' | 'clear';
  interactive?: boolean;
}

/**
 * Clean Apple iOS 26 HIG Liquid Glass wrapper:
 * - Zero artificial border/tint stacking over native GlassView.
 * - Zero height:'100%' wrapper inside BlurView so auto-sized children never collapse.
 * - Automatically falls back when Reduce Transparency is enabled.
 */
export function LiquidGlassSurface({
  style,
  children,
  variant = 'regular',
  interactive = false,
}: LiquidGlassSurfaceProps) {
  const [reduceTransparency, setReduceTransparency] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then(setReduceTransparency)
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener(
      'reduceTransparencyChanged',
      setReduceTransparency
    );
    return () => sub.remove();
  }, []);

  if (reduceTransparency) {
    return <View style={[styles.opaqueFallback, style]}>{children}</View>;
  }

  let glassAvailable = false;
  try {
    glassAvailable = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  } catch {
    glassAvailable = false;
  }

  if (glassAvailable) {
    return (
      <GlassView
        key={interactive ? 'i' : 's'}
        style={[styles.clip, style]}
        glassEffectStyle={variant}
        isInteractive={interactive}
      >
        {children}
      </GlassView>
    );
  }

  if (Platform.OS === 'ios') {
    return (
      <BlurView
        intensity={50}
        tint="systemChromeMaterialDark"
        style={[styles.clip, styles.blurBorder, style]}
      >
        {children}
      </BlurView>
    );
  }

  return <View style={[styles.opaqueFallback, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  blurBorder: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  opaqueFallback: {
    backgroundColor: 'rgba(22, 24, 34, 0.94)',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
});
