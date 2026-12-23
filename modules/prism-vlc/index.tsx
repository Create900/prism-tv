import React from 'react';
import { Platform, StyleSheet, Text, View, ViewProps } from 'react-native';
import { requireNativeModule, requireNativeViewManager } from 'expo-modules-core';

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
  onBuffering?: (event: { nativeEvent: { isBuffering: boolean; buffering: number } }) => void;
  onStats?: (event: { nativeEvent: VlcStats }) => void;
  onEnded?: () => void;
  onPausedBySystem?: () => void;
  onTracksLoaded?: (event: {
    nativeEvent: { audioTracks: VlcTrack[]; subtitleTracks: VlcTrack[] };
  }) => void;
}

export interface PrismVlcViewRef {
  seekTo: (seconds: number) => Promise<void>;
  takeSnapshot: (path: string) => Promise<boolean>;
}

export interface BgDownloadProgressEvent {
  id: string;
  bytesWritten: number;
  totalBytesExpected: number;
  progress: number;
}

export interface BgDownloadCompleteEvent {
  id: string;
  localUri: string;
  bytesWritten: number;
}

export interface BgDownloadErrorEvent {
  id: string;
  error: string;
}

export interface BgDownloadTaskSnapshot {
  id: string;
  status: 'downloading' | 'paused' | 'done' | 'error';
  bytesWritten: number;
  totalBytesExpected: number;
  progress: number;
  localUri: string;
  error: string;
}

export interface PrismBgDownloadNative {
  startBackgroundDownload: (
    id: string,
    url: string,
    destPath: string,
    headers?: Record<string, string>
  ) => Promise<boolean>;
  pauseBackgroundDownload: (id: string) => Promise<string | null>;
  resumeBackgroundDownload: (
    id: string,
    resumeDataBase64: string | null,
    url: string,
    destPath: string,
    headers?: Record<string, string>
  ) => Promise<boolean>;
  cancelBackgroundDownload: (id: string) => Promise<boolean>;
  getAllBackgroundDownloadTasks: () => Promise<BgDownloadTaskSnapshot[]>;
  ackBackgroundDownloadEvents: (ids: string[]) => Promise<void>;
  getSystemVolume: () => Promise<number>;
  setSystemVolume: (level: number) => Promise<boolean>;
  addListener: (
    eventName: 'onDownloadProgress' | 'onDownloadComplete' | 'onDownloadError',
    listener: (event: any) => void
  ) => { remove: () => void };
}

let NativePrismVlcView: React.ComponentType<any> | null = null;
let NativePrismBgModule: PrismBgDownloadNative | null = null;

if (Platform.OS === 'ios' || Platform.OS === 'android') {
  try {
    NativePrismVlcView = requireNativeViewManager('PrismVlc');
  } catch {
    NativePrismVlcView = null;
  }
  try {
    NativePrismBgModule = requireNativeModule('PrismVlc') as unknown as PrismBgDownloadNative;
  } catch {
    NativePrismBgModule = null;
  }
}

export const PrismBgDownload: PrismBgDownloadNative | null = NativePrismBgModule;
export const isNativeVlcAvailable = Boolean(NativePrismVlcView);

export const PrismVlcView = React.forwardRef<PrismVlcViewRef, PrismVlcViewProps>(
  (props, ref) => {
    if (!NativePrismVlcView) {
      return (
        <View style={[styles.fallback, props.style]}>
          <Text style={styles.fallbackText}>VLC Motoru Native Derlemede Aktiftir</Text>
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
