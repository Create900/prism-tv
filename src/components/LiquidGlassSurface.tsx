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
 * Obsidian Bento & Titanium Glass Surface:
 * Preserves native iOS 26 GlassView / BlurView while enforcing Obsidian Bento
 * surfaces (#0D0E12 / #16181F) and crisp hairline borders across iOS & Web.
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
        style={[styles.clip, styles.bentoRim, style]}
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
          styles.bentoRim,
          { backgroundColor: 'rgba(13, 14, 18, 0.84)' },
          style,
        ]}
      >
        {children}
      </BlurView>
    );
  }

  return (
    <View
      style={[
        styles.clip,
        styles.webBentoSurface,
        style,
        tintColor ? { backgroundColor: tintColor } : undefined,
      ]}
    >
      {children}
    </View>
  );
}

export function LiquidGlassContainer({
  style,
  children,
  spacing = 8,
}: LiquidGlassContainerProps) {
  if (checkGlassAvailable()) {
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
  bentoRim: {
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
  },
  webBentoSurface: {
    backgroundColor: 'rgba(13, 14, 18, 0.92)',
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorderStrong,
  },
  opaqueFallback: {
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
  },
});
