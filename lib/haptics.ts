/** Small cues while walking: a buzz before a turn, a buzz and a chime on arrival. */

function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {}
}

let audio: AudioContext | null = null;

/** Two soft notes. Browsers only allow sound after a tap, so this may stay silent. */
function chime() {
  try {
    audio ??= new AudioContext();
    const now = audio.currentTime;
    [660, 880].forEach((freq, i) => {
      const osc = audio!.createOscillator();
      const gain = audio!.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = now + i * 0.14;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(audio!.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  } catch {}
}

/** Call from a tap (like "Start") so iPhone lets the arrival chime play later. */
export function unlockSound() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {}
}

/** One pulse for a right turn, two for a left, so it works in a pocket. */
export function turnCue(side: "left" | "right") {
  vibrate(side === "right" ? 120 : [80, 90, 80]);
}

export function arrivedCue() {
  vibrate([60, 60, 60, 60, 200]);
  chime();
}
