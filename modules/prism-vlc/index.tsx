import React from 'react';
import { Platform, StyleSheet, Text, View, ViewProps } from 'react-native';
import { requireNativeViewManager } from 'expo-modules-core';

export interface VlcTrack {
  id: number;
  name: string;
}

export interface VlcStats {
  engine: string;
  width: number;
  height: number;
  bitrateKbps: number;
  fps: number;
  lostPictures: number;
}

export interface PrismVlcViewProps extends ViewProps {
  sourceUrl: string;
  userAgent?: string;
  httpHeaders?: Record<string, string>;
  paused?: boolean;
  muted?: boolean;
  volume?: number;
  aspectRatio?: 'stretch' | 'contain' | 'fill' | '16:9' | '4:3';
  deinterlaceYadif2x?: boolean;
  smoothMotion?: boolean;
  smoothMotionMode?: 'off' | 'smooth60' | 'cinema120';
  externalSubtitleUri?: string | null;
  subtitleDelayMs?: number;
  audioTrackIndex?: number;
  subtitleTrackIndex?: number;
  networkCachingMs?: number;
  playbackRate?: number;
  onLoad?: (event: { nativeEvent: { engine: string; yadif2x: boolean } }) => void;
  onError?: (event: { nativeEvent: { message: string } }) => void;
  onProgress?: (event: { nativeEvent: { currentTime: number; duration: number } }) => void;
  onStats?: (event: { nativeEvent: VlcStats }) => void;
  onTracksLoaded?: (event: {
    nativeEvent: { audioTracks: VlcTrack[]; subtitleTracks: VlcTrack[] };
  }) => void;
}

export interface PrismVlcViewRef {
  seekTo: (seconds: number) => Promise<void>;
  takeSnapshot: (path: string) => Promise<boolean>;
}

let NativePrismVlcView: React.ComponentType<any> | null = null;

if (Platform.OS === 'ios') {
  try {
    NativePrismVlcView = requireNativeViewManager('PrismVlc');
  } catch {
    NativePrismVlcView = null;
  }
}

export const PrismVlcView = React.forwardRef<PrismVlcViewRef, PrismVlcViewProps>(
  (props, ref) => {
    if (!NativePrismVlcView) {
      return (
        <View style={[styles.fallback, props.style]}>
          <Text style={styles.fallbackText}>VLCKit Motoru iOS Derlemesinde Aktiftir</Text>
        </View>
      );
    }

    return <NativePrismVlcView ref={ref} {...props} />;
  }
);

PrismVlcView.displayName = 'PrismVlcView';

const styles = StyleSheet.create({
  fallback: {
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackText: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 13,
    fontWeight: '600',
  },
});
