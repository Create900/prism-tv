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

export function LiquidGlassSurface({
  style,
  children,
  variant = 'regular',
  interactive = false,
  tintColor,
}: LiquidGlassSurfaceProps) {
  const reduceTransparency = usePrismStore((s) => s.reduceTransparency);
  const uiAnimationMode = usePrismStore((s) => s.uiAnimationMode);
  const resolvedInteractive = interactive && uiAnimationMode !== 'off';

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
        style={[styles.clip, style]}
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
        intensity={65}
        tint="systemChromeMaterialDark"
        style={[
          styles.clip,
          styles.rim,
          { backgroundColor: tintColor || 'rgba(22, 22, 24, 0.72)' },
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
        styles.webSurface,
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

const webBlurStyle =
  Platform.OS === 'web'
    ? ({
        backdropFilter: 'blur(24px) saturate(160%)',
        WebkitBackdropFilter: 'blur(24px) saturate(160%)',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.18)',
      } as ViewStyle)
    : {};

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  rim: {
    borderWidth: 0.5,
    borderColor: PRISM_COLORS.bentoBorderStrong,
  },
  webSurface: {
    backgroundColor: 'rgba(22, 22, 24, 0.72)',
    borderWidth: 0.5,
    borderColor: PRISM_COLORS.bentoBorderStrong,
    ...webBlurStyle,
  },
  opaqueFallback: {
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 0.5,
    borderColor: PRISM_COLORS.bentoBorder,
  },
});
