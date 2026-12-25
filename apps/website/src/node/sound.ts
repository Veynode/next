/**
 * What the desktops play, for the button of their sound: a little tune as of a music box, and a tick for each press and
 * key. Made here, so there is no recording. As the engine sends it: packets of 20 ms, 48 kHz, stereo, 16 bit.
 * No noise and nothing deep: the sea that was here first was frightening.
 */
const RATE = 48_000,
  PACKET = 960,
  BEAT = RATE * 0.3;
type Note = { hz: number; for: number; loud: number; from: number; side: number };
const TICKS: Record<string, [hz: number, long: number, loud: number]> = {
  press: [1320, 0.05, 0.035],
  key: [990, 0.04, 0.025],
};
/** By the numbers of MIDI, one for each half beat, 0 is a rest: C, A minor, F, G, and home. All in one major key. */
const TUNE = [
  76, 0, 79, 0, 84, 0, 79, 0, 81, 0, 79, 76, 72, 0, 0, 0, 77, 0, 81, 0, 84, 0, 81, 0, 79, 0, 74, 0, 79, 0, 0, 0, 76, 0,
  79, 0, 84, 0, 88, 0, 86, 84, 81, 0, 84, 0, 0, 0, 81, 0, 79, 0, 77, 0, 74, 0, 72, 0, 76, 0, 72, 0, 0, 0,
];
const UNDER = [
  [60, 67],
  [57, 64],
  [65, 69],
  [55, 62],
  [60, 67],
  [57, 64],
  [65, 67],
  [60, 64],
];
const hz = (key: number) => 440 * 2 ** ((key - 69) / 12);

export function makeSound(send: (packet: Uint8Array) => void) {
  let at = 0,
    step = 0,
    notes: Note[] = [],
    timer = 0,
    began = 0;
  const add = (tone: number, long: number, loud: number, from: number, side = 0.5) =>
    void notes.push({ hz: tone, for: long, loud, from, side });
  const packet = () => {
    while (step * BEAT < at + PACKET) {
      const from = Math.round(step * BEAT),
        i = step++ % TUNE.length,
        key = TUNE[i]!,
        under = UNDER[i >> 3]!;
      if (key) add(hz(key), 1.3, 0.075, from, 0.58);
      if (i % 8 === 0) add(hz(under[0]!), 1.8, 0.045, from, 0.4);
      if (i % 8 === 4) add(hz(under[1]!), 1.6, 0.035, from, 0.4);
    }
    const bytes = new Uint8Array(PACKET * 4),
      pcm = new Int16Array(bytes.buffer);
    for (let i = 0; i < PACKET; i++, at++) {
      let left = 0,
        right = 0;
      for (const n of notes) {
        const s = (at - n.from) / RATE;
        if (s < 0 || s > n.for) continue;
        const w = 6.283185 * n.hz * s,
          v =
            (Math.sin(w) + 0.16 * Math.sin(2 * w) * Math.exp(-5 * s) + 0.07 * Math.sin(4 * w) * Math.exp(-14 * s)) *
            n.loud *
            Math.min(1, s * 160) *
            Math.exp((-4.5 * s) / n.for) *
            Math.min(1, (n.for - s) * 60);
        left += v * (1 - n.side);
        right += v * n.side;
      }
      // It comes in softly, whenever it is turned on.
      const start = Math.min(1, at / RATE) * 2;
      pcm[i * 2] = Math.max(-1, Math.min(1, left * start)) * 32767;
      pcm[i * 2 + 1] = Math.max(-1, Math.min(1, right * start)) * 32767;
    }
    notes = notes.filter((n) => at - n.from < n.for * RATE);
    return bytes;
  };
  const stop = () => {
    clearInterval(timer);
    timer = 0;
  };
  return {
    stop,
    tick: (name: string) => {
      if (timer) add(...TICKS[name]!, at);
    },
    turn: (on: boolean) => {
      if (!on) return stop();
      if (timer) return;
      at = step = 0;
      notes = [];
      began = performance.now();
      let sent = 0;
      timer = window.setInterval(() => {
        const due = Math.floor((performance.now() - began) / 20) + 2;
        if (due - sent > 12) {
          began += (due - sent - 3) * 20;
          return;
        } // The page was held up, or not in front: go on from now.
        while (sent < due) {
          sent++;
          send(packet());
        }
      }, 20);
    },
  };
}
