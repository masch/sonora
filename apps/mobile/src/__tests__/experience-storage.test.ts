import * as FileSystem from 'expo-file-system/legacy';

import {
  experienceIdFromLocalUri,
  nativeExperienceAudioUri,
  nativeExperienceDir,
  nativeExperienceMetadataUri,
  WEB_AUDIO_CACHE_NAME,
  webExperienceCacheKey,
} from '@/services/experience-storage';

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: '/mock-documents/',
}));

describe('experience-storage', () => {
  it('builds the native layout from one directory', () => {
    expect(nativeExperienceDir('track-1')).toBe(
      `${FileSystem.documentDirectory}experiences/track-1/`,
    );
    expect(nativeExperienceAudioUri('track-1')).toBe(
      `${FileSystem.documentDirectory}experiences/track-1/audio.mp3`,
    );
    expect(nativeExperienceMetadataUri('track-1')).toBe(
      `${FileSystem.documentDirectory}experiences/track-1/metadata.json`,
    );
  });

  it('builds the stable web Cache Storage key and cache name', () => {
    expect(WEB_AUDIO_CACHE_NAME).toBe('sonora-experience-audio-cache');
    expect(webExperienceCacheKey('track-1')).toBe('https://sonora.local/experiences/track-1');
  });

  it('extracts the experience id from a local audio uri only when it has the experiences segment', () => {
    expect(experienceIdFromLocalUri('/mock-documents/experiences/track-1/audio.mp3')).toBe(
      'track-1',
    );
    expect(experienceIdFromLocalUri('blob:https://example.com/uuid')).toBeNull();
    expect(experienceIdFromLocalUri(null)).toBeNull();
  });
});
