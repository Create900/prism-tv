import React, { useImperativeHandle } from 'react';
import { StyleSheet, Text, View, ViewProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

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

export const PrismBgDownload = null;

export const PrismVlcView = React.forwardRef<PrismVlcViewRef, PrismVlcViewProps>(
  ({ style, paused, muted, aspectRatio = 'contain', smoothMotionMode = 'smooth60', onLoad, onTracksLoaded }, ref) => {
    useImperativeHandle(ref, () => ({
      seekTo: async () => {},
      takeSnapshot: async () => true,
    }));

    React.useEffect(() => {
      const timer = setTimeout(() => {
        onLoad?.({ nativeEvent: { engine: 'VLCKit (Web Preview)', yadif2x: false } });
        onTracksLoaded?.({
          nativeEvent: {
            audioTracks: [
              { id: 1, name: 'Türkçe (AAC 5.1)' },
              { id: 2, name: 'English (AC3)' },
            ],
            subtitleTracks: [
              { id: -1, name: 'Kapalı' },
              { id: 1, name: 'Türkçe (UTF-8)' },
              { id: 2, name: 'English' },
            ],
          },
        });
      }, 200);
      return () => clearTimeout(timer);
    }, [onLoad, onTracksLoaded]);

    return (
      <View style={[styles.previewBox, style]}>
        <View style={styles.badgeRow}>
          <View style={styles.badge}>
            <View style={[styles.dot, paused && styles.dotPaused]} />
            <Text style={styles.badgeText}>
              {paused ? 'DURAKLATILDI' : 'VLCKIT WEB ÖNİZLEME'}
            </Text>
          </View>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {smoothMotionMode === 'cinema120' ? '120HZ' : smoothMotionMode === 'smooth60' ? '60FPS' : 'NATIVE'} · {aspectRatio.toUpperCase()}
            </Text>
          </View>
        </View>

        <View style={styles.centerStage}>
          <View style={styles.iconCircle}>
            <Ionicons name={paused ? 'pause' : 'play'} size={34} color="#D4AF7A" />
          </View>
          <Text style={styles.title}>Donanım Hızlandırmalı VLCKit Sahnesi</Text>
          <Text style={styles.subtitle}>
            iOS cihazda gerçek RTMP / HLS / MKV akışı burada oynatılır{muted ? ' (Sessiz)' : ''}
          </Text>
        </View>
      </View>
    );
  }
);

PrismVlcView.displayName = 'PrismVlcView';

const styles = StyleSheet.create({
  previewBox: {
    flex: 1,
    backgroundColor: '#050608',
    justifyContent: 'space-between',
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 122, 0.16)',
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 32,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(13, 14, 18, 0.88)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#30D158',
  },
  dotPaused: {
    backgroundColor: '#D4AF7A',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  centerStage: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 40,
    gap: 8,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(212, 175, 122, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 122, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    color: 'rgba(255,255,255,0.58)',
    fontSize: 12,
    textAlign: 'center',
    maxWidth: 280,
  },
});
