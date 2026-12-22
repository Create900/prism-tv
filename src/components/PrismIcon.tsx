import React from 'react';
import { Platform, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SymbolView, type SFSymbol, type SymbolWeight } from 'expo-symbols';

export type PrismSymbolName =
  | 'tv'
  | 'tv.fill'
  | 'film'
  | 'film.fill'
  | 'square.stack.3d.up'
  | 'square.stack.3d.up.fill'
  | 'arrow.down.circle'
  | 'arrow.down.circle.fill'
  | 'gearshape'
  | 'gearshape.fill'
  | 'play.fill'
  | 'pause.fill'
  | 'plus'
  | 'checkmark'
  | 'checkmark.circle.fill'
  | 'stop.circle'
  | 'magnifyingglass'
  | 'xmark'
  | 'chevron.left'
  | 'chevron.right'
  | 'chevron.down'
  | 'heart'
  | 'heart.fill'
  | 'pip'
  | 'airplayvideo'
  | 'rectangle.grid.2x2'
  | 'captions.bubble'
  | 'captions.bubble.fill'
  | 'speaker.wave.2'
  | 'speaker.wave.2.fill'
  | 'speaker.slash'
  | 'arrow.up.left.and.arrow.down.right'
  | 'arrow.left.arrow.right'
  | 'aspectratio'
  | 'forward.end.fill'
  | 'gobackward.15'
  | 'goforward.15'
  | 'person.crop.circle'
  | 'person.2.fill'
  | 'play.rectangle.fill'
  | 'externaldrive.fill'
  | 'lock.fill'
  | 'arrow.triangle.2.circlepath'
  | 'trash'
  | 'square.and.arrow.up'
  | 'doc.text'
  | 'antenna.radiowaves.left.and.right'
  | 'globe'
  | 'sparkles'
  | 'iphone'
  | 'info.circle'
  | 'speedometer'
  | 'moon'
  | 'moon.fill'
  | 'lock.open.fill'
  | 'sun.max.fill'
  | 'gobackward.10'
  | 'goforward.10'
  | 'forward.fill'
  | 'clock.arrow.circlepath';

const WEB_ICON_MAP: Record<PrismSymbolName, keyof typeof Ionicons.glyphMap> = {
  tv: 'tv-outline',
  'tv.fill': 'tv',
  film: 'film-outline',
  'film.fill': 'film',
  'square.stack.3d.up': 'albums-outline',
  'square.stack.3d.up.fill': 'albums',
  'arrow.down.circle': 'arrow-down-circle-outline',
  'arrow.down.circle.fill': 'arrow-down-circle',
  gearshape: 'settings-outline',
  'gearshape.fill': 'settings',
  'play.fill': 'play',
  'pause.fill': 'pause',
  plus: 'add',
  checkmark: 'checkmark',
  'checkmark.circle.fill': 'checkmark-circle',
  'stop.circle': 'stop-circle-outline',
  magnifyingglass: 'search',
  xmark: 'close',
  'chevron.left': 'chevron-back',
  'chevron.right': 'chevron-forward',
  'chevron.down': 'chevron-down',
  heart: 'heart-outline',
  'heart.fill': 'heart',
  pip: 'browsers-outline',
  airplayvideo: 'tv-outline',
  'rectangle.grid.2x2': 'grid-outline',
  'captions.bubble': 'chatbox-ellipses-outline',
  'captions.bubble.fill': 'chatbox-ellipses',
  'speaker.wave.2': 'volume-high-outline',
  'speaker.wave.2.fill': 'volume-high',
  'speaker.slash': 'volume-mute-outline',
  'arrow.up.left.and.arrow.down.right': 'expand-outline',
  'arrow.left.arrow.right': 'swap-horizontal-outline',
  aspectratio: 'scan-outline',
  'forward.end.fill': 'play-skip-forward',
  'gobackward.15': 'play-back',
  'goforward.15': 'play-forward',
  'person.crop.circle': 'person-circle-outline',
  'person.2.fill': 'people',
  'play.rectangle.fill': 'play-circle',
  'externaldrive.fill': 'hardware-chip',
  'lock.fill': 'lock-closed',
  'arrow.triangle.2.circlepath': 'sync',
  trash: 'trash-outline',
  'square.and.arrow.up': 'share-outline',
  'doc.text': 'document-text-outline',
  'antenna.radiowaves.left.and.right': 'radio-outline',
  globe: 'globe-outline',
  sparkles: 'sparkles-outline',
  iphone: 'phone-portrait-outline',
  'info.circle': 'information-circle-outline',
  speedometer: 'speedometer-outline',
  moon: 'moon-outline',
  'moon.fill': 'moon',
  'lock.open.fill': 'lock-open',
  'sun.max.fill': 'sunny',
  'gobackward.10': 'play-back',
  'goforward.10': 'play-forward',
  'forward.fill': 'play-forward',
  'clock.arrow.circlepath': 'time-outline',
};

interface PrismIconProps {
  name: PrismSymbolName;
  size?: number;
  color?: string;
  weight?: SymbolWeight;
  style?: StyleProp<ViewStyle>;
}

export function PrismIcon({
  name,
  size = 20,
  color = '#FFFFFF',
  weight = 'medium',
  style,
}: PrismIconProps) {
  if (Platform.OS === 'ios') {
    return (
      <SymbolView
        name={name as SFSymbol}
        size={size}
        tintColor={color}
        weight={weight}
        type="monochrome"
        resizeMode="scaleAspectFit"
        style={[{ width: size, height: size }, style]}
      />
    );
  }

  return (
    <Ionicons
      name={WEB_ICON_MAP[name] ?? 'ellipse'}
      size={size}
      color={color}
      style={style as never}
    />
  );
}
