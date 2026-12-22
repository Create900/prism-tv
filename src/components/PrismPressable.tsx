import React from 'react';
import { Pressable, PressableProps, StyleProp, ViewStyle } from 'react-native';
import { usePrismStore } from '@/store/usePrismStore';

export type PrismPressableProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
};

/**
 * Mode-aware Pressable:
 * - 'off': zero animation, instant response
 * - 'subtle' / 'dynamic': gentle native iOS opacity (0.85) touch without scale distortion
 */
export function PrismPressable({ style, ...rest }: PrismPressableProps) {
  const uiAnimationMode = usePrismStore((s) => s.uiAnimationMode);

  return (
    <Pressable
      {...rest}
      style={(state) => {
        const baseStyle = typeof style === 'function' ? style(state) : style;
        if (state.pressed && uiAnimationMode !== 'off') {
          return [baseStyle, { opacity: 0.85 }];
        }
        return baseStyle;
      }}
    />
  );
}
