type SoundName = 'scan' | 'error' | 'guardianArrival' | 'alarm';

const SAMPLE_RATE = 8000;

/** Encodes a run of tones as a base-64 WAV (8-bit mono), so no audio files need shipping. */
function toneWav(frequencies: readonly number[], secondsEach: number): string {
  const perTone = Math.floor(SAMPLE_RATE * secondsEach);
  const length = perTone * frequencies.length;
  const bytes = new Uint8Array(44 + length);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string): void => {
    for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i);
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + length, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, 'data');
  view.setUint32(40, length, true);
  for (let i = 0; i < length; i++) {
    const frequency = frequencies[Math.floor(i / perTone)];
    const fade = 1 - (i % perTone) / perTone;
    const wave = Math.sin((2 * Math.PI * frequency * i) / SAMPLE_RATE);
    bytes[44 + i] = 128 + Math.round(wave * fade * 70);
  }
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...bytes))}`;
}

/** Muted by default: browsers block audio until the visitor interacts with the page. */
export class Sound {
  muted = true;

  private readonly clips: Record<SoundName, { url: string; volume: number; gapMs: number }> = {
    scan: { url: toneWav([1250], 0.06), volume: 0.15, gapMs: 120 },
    error: { url: toneWav([420, 300], 0.14), volume: 0.4, gapMs: 400 },
    alarm: { url: toneWav([880, 620, 880, 620], 0.12), volume: 0.4, gapMs: 1500 },
    guardianArrival: { url: toneWav([660, 880], 0.1), volume: 0.35, gapMs: 400 },
  };
  private readonly lastPlayed = new Map<SoundName, number>();

  play(name: SoundName): void {
    if (this.muted) return;
    const clip = this.clips[name];
    const now = performance.now();
    // At high speed there are dozens of scans a second; play only some of them.
    if (now - (this.lastPlayed.get(name) ?? -Infinity) < clip.gapMs) return;
    this.lastPlayed.set(name, now);
    const audio = new Audio(clip.url);
    audio.volume = clip.volume;
    audio.play().catch(() => {
      // Playback can be refused by browser policy. The simulation does not depend on it.
    });
  }
}
