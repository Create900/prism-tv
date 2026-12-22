import React from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassContainer, GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { usePrismStore } from '@/store/usePrismStore';

interface LiquidGlassSurfaceProps {
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  variant?: 'regular' | 'clear';
  interactive?: boolean;
  tintColor?: string;
}

interface LiquidGlassContainerProps {
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  spacing?: number;
}

function checkGlassAvailable(): boolean {
  try {
    return Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
}

/**
 * Clean Apple iOS 26 HIG Liquid Glass wrapper:
 * - Zero artificial border/tint stacking over native GlassView.
 * - Uses native `tintColor` prop instead of `backgroundColor` style overrides.
 * - Reads `reduceTransparency` synchronously from Zustand store (no mount flash).
 */
export function LiquidGlassSurface({
  style,
  children,
  variant = 'regular',
  interactive = false,
  tintColor,
}: LiquidGlassSurfaceProps) {
  const reduceTransparency = usePrismStore((s) => s.reduceTransparency);

  if (reduceTransparency) {
    return (
      <View
        style={[
          styles.opaqueFallback,
          style,
          tintColor ? { backgroundColor: tintColor } : undefined,
        ]}
      >
        {children}
      </View>
    );
  }

  if (checkGlassAvailable()) {
    return (
      <GlassView
        key={interactive ? 'i' : 's'}
        style={[styles.clip, style]}
        glassEffectStyle={variant}
        isInteractive={interactive}
        tintColor={tintColor}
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
        style={[
          styles.clip,
          styles.blurBorder,
          style,
          tintColor ? { backgroundColor: tintColor } : undefined,
        ]}
      >
        {children}
      </BlurView>
    );
  }

  return (
    <View
      style={[
        styles.opaqueFallback,
        style,
        tintColor ? { backgroundColor: tintColor } : undefined,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * Native GlassContainer wrapper for grouping adjacent Liquid Glass elements
 * (e.g., dock capsules, player top action orbs) so they merge and react together.
 */
export function LiquidGlassContainer({
  style,
  children,
  spacing = 10,
}: LiquidGlassContainerProps) {
  const reduceTransparency = usePrismStore((s) => s.reduceTransparency);

  if (!reduceTransparency && checkGlassAvailable()) {
    return (
      <GlassContainer spacing={spacing} style={style}>
        {children}
      </GlassContainer>
    );
  }

  return <View style={style}>{children}</View>;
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
