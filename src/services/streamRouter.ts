import { Platform } from 'react-native';
import { PlaybackEngine, StreamItem } from '@/types/iptv';
import { isNativeVlcAvailable } from '../../modules/prism-vlc';

const VLC_REQUIRED_EXTS = new Set(['mkv', 'avi', 'ts', 'flv', 'wmv', 'rmvb', 'm2ts', 'mpg', 'mpeg']);

/**
 * Decides the optimal video engine for iPhone 16 Pro:
 * - AVPlayer (expo-video): native HLS (.m3u8) / MP4 with lowest battery draw, PiP, and AirPlay.
 * - VLCKit (MobileVLCKit): MKV, raw MPEG-TS, AVI, AC3/EAC3/DTS audio, Stalker streams,
 *   plus Yadif 2x hardware 50/60 FPS deinterlacing.
 * - Expo Go fallback: when native PrismVlc is unavailable on iOS, route to AVPlayer (expo-video).
 */
export function selectInitialEngine(
  item: Pick<StreamItem, 'streamUrl' | 'containerExt' | 'engineHint'>
): PlaybackEngine {
  if (Platform.OS !== 'web' && !isNativeVlcAvailable) {
    return 'AVPlayer';
  }
  if (item.engineHint) return item.engineHint;

  const ext = (item.containerExt || '').toLowerCase();
  if (VLC_REQUIRED_EXTS.has(ext)) return 'VLCKit';

  const urlLower = item.streamUrl.toLowerCase();
  if (
    urlLower.includes('.mkv') ||
    urlLower.includes('.avi') ||
    urlLower.includes('.ts?') ||
    urlLower.endsWith('.ts') ||
    urlLower.startsWith('rtsp://') ||
    urlLower.startsWith('rtmp://')
  ) {
    return 'VLCKit';
  }

  return 'AVPlayer';
}

export function getFallbackEngine(current: PlaybackEngine): PlaybackEngine {
  if (Platform.OS !== 'web' && !isNativeVlcAvailable) {
    return 'AVPlayer';
  }
  return current === 'AVPlayer' ? 'VLCKit' : 'AVPlayer';
}
