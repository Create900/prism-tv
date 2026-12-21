import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';

interface LiquidGlassSurfaceProps {
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  variant?: 'regular' | 'clear';
  interactive?: boolean;
  tintColor?: string;
}

/**
 * HIG-compliant adaptive Liquid Glass wrapper:
 * - Uses native iOS 26 GlassView (expo-glass-effect) when supported.
 * - Falls back to UIVisualEffectView BlurView on older iOS.
 * - Respects AccessibilityInfo.isReduceTransparencyEnabled().
 */
export function LiquidGlassSurface({
  style,
  children,
  variant = 'regular',
  interactive = false,
  tintColor = 'rgba(16, 18, 28, 0.44)',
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
        key={interactive ? 'interactive' : 'static'}
        style={[styles.rim, style]}
        glassEffectStyle={variant}
        tintColor={tintColor}
        isInteractive={interactive}
      >
        {children}
      </GlassView>
    );
  }

  if (Platform.OS === 'ios') {
    return (
      <BlurView
        intensity={48}
        tint="systemThinMaterialDark"
        style={[styles.blurFallback, styles.rim, style]}
      >
        <View style={styles.smokedOverlay}>{children}</View>
      </BlurView>
    );
  }

  return <View style={[styles.opaqueFallback, styles.rim, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  rim: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth + 0.35,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    borderTopColor: 'rgba(255, 255, 255, 0.52)',
  },
  blurFallback: {
    overflow: 'hidden',
  },
  smokedOverlay: {
    backgroundColor: 'rgba(14, 16, 26, 0.42)',
    width: '100%',
    height: '100%',
  },
  opaqueFallback: {
    backgroundColor: 'rgba(22, 24, 34, 0.92)',
    overflow: 'hidden',
  },
});
