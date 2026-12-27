import * as FileSystem from 'expo-file-system/legacy';

/** Cache Storage bucket where web audio downloads live. */
export const WEB_AUDIO_CACHE_NAME = 'sonora-audio-cache';

/**
 * Synthetic, stable Cache Storage key for one track's audio. Not a real URL:
 * download, playback and theme checks must all use the same entry.
 */
export function webTrackCacheKey(trackId: string): string {
  return `https://sonora.local/tracks/${trackId}`;
}

/** Native directory holding one track's audio and metadata. */
export function nativeTrackDir(trackId: string): string {
  return `${FileSystem.documentDirectory}tracks/${trackId}/`;
}

export function nativeTrackAudioUri(trackId: string): string {
  return `${nativeTrackDir(trackId)}audio.mp3`;
}

export function nativeTrackMetadataUri(trackId: string): string {
  return `${nativeTrackDir(trackId)}metadata.json`;
}

/** Track id encoded in a local audio path, or null when the uri is not one. */
export function trackIdFromLocalUri(uri: string | null): string | null {
  if (!uri) return null;
  const marker = '/tracks/';
  if (!uri.includes(marker)) return null;
  const afterTracks = uri.split(marker)[1];
  const trackId = afterTracks?.split('/')[0];
  return trackId || null;
}
