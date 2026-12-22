import React from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassContainer, GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_COLORS } from '@/theme/prismTheme';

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
 * Dark Prism & Spectral Crystal Liquid Glass wrapper:
 * - Preserves iOS 26 HIG native GlassView / BlurView / reduceTransparency fallback
 * - Applies diamond-cut specular crystal edge reflection (0.5px-1px top/left highlight)
 */
export function LiquidGlassSurface({
  style,
  children,
  variant = 'regular',
  interactive = false,
  tintColor,
}: LiquidGlassSurfaceProps) {
  const reduceTransparency = usePrismStore((s) => s.reduceTransparency);
  const uiAnimationMode = usePrismStore((s) => s.uiAnimationMode);
  const resolvedInteractive = interactive && uiAnimationMode === 'dynamic';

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
        key={resolvedInteractive ? 'i' : 's'}
        style={[styles.clip, styles.crystalRim, style]}
        glassEffectStyle={variant}
        isInteractive={resolvedInteractive}
        tintColor={tintColor}
      >
        {children}
      </GlassView>
    );
  }

  if (Platform.OS === 'ios') {
    return (
      <BlurView
        intensity={55}
        tint="systemChromeMaterialDark"
        style={[
          styles.clip,
          styles.crystalRim,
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
  crystalRim: {
    borderWidth: 0.75,
    borderTopColor: PRISM_COLORS.crystalBorderTop,
    borderLeftColor: PRISM_COLORS.crystalBorder,
    borderRightColor: PRISM_COLORS.crystalBorderSubtle,
    borderBottomColor: PRISM_COLORS.crystalBorderSubtle,
  },
  opaqueFallback: {
    backgroundColor: 'rgba(13, 14, 20, 0.96)',
    overflow: 'hidden',
    borderWidth: 0.75,
    borderTopColor: PRISM_COLORS.crystalBorderTop,
    borderLeftColor: PRISM_COLORS.crystalBorder,
    borderRightColor: PRISM_COLORS.crystalBorderSubtle,
    borderBottomColor: PRISM_COLORS.crystalBorderSubtle,
  },
});
