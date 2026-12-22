import { Dimensions, Platform, useWindowDimensions } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';

export const TABLET_BREAKPOINT = 768;

export function isTabletDimensions(width: number, height: number): boolean {
  return width >= TABLET_BREAKPOINT || Math.min(width, height) >= 600;
}

export function useTabletLayout() {
  const { width, height } = useWindowDimensions();
  const isTablet = isTabletDimensions(width, height);
  const isLandscape = width > height;
  return { width, height, isTablet, isLandscape };
}

export function syncDefaultOrientation(): void {
  if (Platform.OS === 'web') return;
  const { width, height } = Dimensions.get('window');
  if (isTabletDimensions(width, height)) {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.ALL).catch(() => {
      ScreenOrientation.unlockAsync().catch(() => {});
    });
  } else {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
  }
}
