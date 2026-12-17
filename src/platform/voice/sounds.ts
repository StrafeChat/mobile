/** The web's call cues, bundled locally so playback never fetches a remote asset. */
import { createAudioPlayer } from 'expo-audio';
import { voiceSettings } from '@web/stores/voiceSettings';
export type VoiceSound = 'join' | 'leave' | 'mute' | 'unmute' | 'deafen' | 'undeafen';
const sounds: Record<VoiceSound, number> = {
  join: require('./assets/join.wav'), leave: require('./assets/leave.wav'),
  mute: require('./assets/mute.wav'), unmute: require('./assets/unmute.wav'),
  deafen: require('./assets/deafen.wav'), undeafen: require('./assets/undeafen.wav'),
};
const lastPlayed = new Map<VoiceSound, number>();
export function playVoiceSound(kind: VoiceSound): void {
  if (!voiceSettings.callSounds || voiceSettings.callSoundsVolume <= 0) return;
  const now = Date.now();
  if (now - (lastPlayed.get(kind) ?? 0) < 150) return;
  lastPlayed.set(kind, now);
  try {
    const player = createAudioPlayer(sounds[kind]);
    player.volume = Math.max(0, Math.min(1, voiceSettings.callSoundsVolume / 100));
    player.play();
    setTimeout(() => { try { player.remove(); } catch { /* already released */ } }, 1500);
  } catch { /* A sound must never interrupt the call. */ }
}
