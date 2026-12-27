import * as FileSystem from 'expo-file-system/legacy';

/** Cache Storage bucket where web experience audio downloads live. */
export const WEB_AUDIO_CACHE_NAME = 'sonora-experience-audio-cache';

/**
 * Synthetic, stable Cache Storage key for one experience's audio. Not a real
 * URL: download, playback and theme checks must all use the same entry.
 */
export function webExperienceCacheKey(experienceId: string): string {
  return `https://sonora.local/experiences/${experienceId}`;
}

/** Native directory holding one experience's audio and metadata. */
export function nativeExperienceDir(experienceId: string): string {
  return `${FileSystem.documentDirectory}experiences/${experienceId}/`;
}

export function nativeExperienceAudioUri(experienceId: string): string {
  return `${nativeExperienceDir(experienceId)}audio.mp3`;
}

export function nativeExperienceMetadataUri(experienceId: string): string {
  return `${nativeExperienceDir(experienceId)}metadata.json`;
}

/** Experience id encoded in a local audio path, or null when the uri is not one. */
export function experienceIdFromLocalUri(uri: string | null): string | null {
  if (!uri) return null;
  const marker = '/experiences/';
  if (!uri.includes(marker)) return null;
  const afterExperiences = uri.split(marker)[1];
  const experienceId = afterExperiences?.split('/')[0];
  return experienceId || null;
}
