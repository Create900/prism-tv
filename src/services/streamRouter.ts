import { PlaybackEngine, StreamItem } from '@/types/iptv';

const VLC_REQUIRED_EXTS = new Set(['mkv', 'avi', 'ts', 'flv', 'wmv', 'rmvb', 'm2ts', 'mpg', 'mpeg']);

/**
 * Decides the optimal video engine for iPhone 16 Pro:
 * - AVPlayer (expo-video): native HLS (.m3u8) / MP4 with lowest battery draw, PiP, and AirPlay.
 * - VLCKit (MobileVLCKit): MKV, raw MPEG-TS, AVI, AC3/EAC3/DTS audio, Stalker streams,
 *   plus Yadif 2x hardware 50/60 FPS deinterlacing.
 */
export function selectInitialEngine(
  item: Pick<StreamItem, 'streamUrl' | 'containerExt' | 'engineHint'>
): PlaybackEngine {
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
  return current === 'AVPlayer' ? 'VLCKit' : 'AVPlayer';
}
