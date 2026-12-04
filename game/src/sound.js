// Sound: tiny WebAudio bleeps, no audio files. One shared AudioContext, created
// lazily on the first user gesture so browsers allow it.

let ctx = null;
let muted = false;

export function setMuted(value) {
  muted = value;
}

export function isMuted() {
  return muted;
}

function audio() {
  if (ctx === null) {
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** Play a short tone: frequency in Hz, length in seconds, waveform, volume. */
function tone(freq, seconds, type = 'sine', volume = 0.12, when = 0) {
  if (muted) return;
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + when;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + seconds + 0.05);
}

export const sfx = {
  /** A keypress tick. */
  key() {
    tone(660, 0.05, 'square', 0.04);
  },
  /** A valid ladder step: a rising two-note chirp. */
  good() {
    tone(523.25, 0.09, 'sine', 0.12);
    tone(783.99, 0.14, 'sine', 0.12, 0.07);
  },
  /** A green letter: a bright ping. */
  hit() {
    tone(1046.5, 0.12, 'sine', 0.1);
  },
  /** An invalid guess: a low buzz. */
  bad() {
    tone(160, 0.18, 'sawtooth', 0.08);
  },
  /** The ladder is finished: a little fanfare. */
  win() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.22, 'sine', 0.12, i * 0.09));
  },
  /** Time is running out: a warning tick. */
  tick() {
    tone(880, 0.06, 'square', 0.05);
  },
  /** The round ends: a falling note. */
  over() {
    tone(392, 0.25, 'sine', 0.1);
    tone(261.63, 0.4, 'sine', 0.1, 0.18);
  },
};
