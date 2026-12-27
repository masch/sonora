import * as FileSystem from 'expo-file-system/legacy';

import {
  nativeTrackAudioUri,
  nativeTrackDir,
  nativeTrackMetadataUri,
  trackIdFromLocalUri,
  WEB_AUDIO_CACHE_NAME,
  webTrackCacheKey,
} from '@/services/track-storage';

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: '/mock-documents/',
}));

describe('track-storage', () => {
  it('builds the native layout from one directory', () => {
    expect(nativeTrackDir('track-1')).toBe(`${FileSystem.documentDirectory}tracks/track-1/`);
    expect(nativeTrackAudioUri('track-1')).toBe(
      `${FileSystem.documentDirectory}tracks/track-1/audio.mp3`,
    );
    expect(nativeTrackMetadataUri('track-1')).toBe(
      `${FileSystem.documentDirectory}tracks/track-1/metadata.json`,
    );
  });

  it('builds the stable web Cache Storage key and cache name', () => {
    expect(WEB_AUDIO_CACHE_NAME).toBe('sonora-audio-cache');
    expect(webTrackCacheKey('track-1')).toBe('https://sonora.local/tracks/track-1');
  });

  it('extracts the track id from a local audio uri only when it has the tracks segment', () => {
    expect(trackIdFromLocalUri('/mock-documents/tracks/track-1/audio.mp3')).toBe('track-1');
    expect(trackIdFromLocalUri('blob:https://example.com/uuid')).toBeNull();
    expect(trackIdFromLocalUri(null)).toBeNull();
  });
});
