import React, { useEffect, useImperativeHandle, useRef } from 'react';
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

export const PrismBgDownload: PrismBgDownloadNative | null = null;
export const isNativeVlcAvailable = false;

export const PrismVlcView = React.forwardRef<PrismVlcViewRef, PrismVlcViewProps>(
  (
    {
      style,
      sourceUrl,
      paused = false,
      muted = false,
      volume = 1,
      aspectRatio = 'contain',
      smoothMotionMode = 'smooth60',
      playbackRate = 1,
      onLoad,
      onError,
      onProgress,
      onEnded,
      onTracksLoaded,
    },
    ref
  ) => {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const isDirectVideo = /\.(mp4|m4v|webm|mov)(\?|$)/i.test(sourceUrl || '');

    useImperativeHandle(ref, () => ({
      seekTo: async (seconds: number) => {
        if (videoRef.current && Number.isFinite(seconds)) {
          videoRef.current.currentTime = Math.max(0, seconds);
        }
      },
      takeSnapshot: async () => true,
    }));

    useEffect(() => {
      const v = videoRef.current;
      if (!v || !isDirectVideo) return;
      if (paused) {
        v.pause();
      } else {
        v.play().catch(() => {});
      }
    }, [paused, isDirectVideo, sourceUrl]);

    useEffect(() => {
      const v = videoRef.current;
      if (!v || !isDirectVideo) return;
      v.muted = Boolean(muted);
      v.volume = Math.max(0, Math.min(1, volume));
      v.playbackRate = playbackRate || 1;
    }, [muted, volume, playbackRate, isDirectVideo]);

    useEffect(() => {
      if (isDirectVideo) return;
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
    }, [isDirectVideo, sourceUrl]);

    if (isDirectVideo) {
      const objectFit =
        aspectRatio === 'fill' ? 'cover' : aspectRatio === 'stretch' ? 'fill' : 'contain';
      return (
        <View style={[styles.videoHost, style]}>
          <video
            ref={videoRef}
            src={sourceUrl}
            autoPlay={!paused}
            muted={muted}
            playsInline
            style={{ width: '100%', height: '100%', objectFit, backgroundColor: '#000' }}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              onLoad?.({ nativeEvent: { engine: 'VLCKit (Web Video)', yadif2x: false } });
              onProgress?.({
                nativeEvent: {
                  currentTime: el.currentTime || 0,
                  duration: Number.isFinite(el.duration) ? el.duration : 0,
                },
              });
            }}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              onProgress?.({
                nativeEvent: {
                  currentTime: el.currentTime || 0,
                  duration: Number.isFinite(el.duration) ? el.duration : 0,
                },
              });
            }}
            onEnded={() => onEnded?.()}
            onError={() => onError?.({ nativeEvent: { message: 'Web video yüklenemedi.' } })}
          />
        </View>
      );
    }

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
  videoHost: {
    flex: 1,
    backgroundColor: '#000000',
  },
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
