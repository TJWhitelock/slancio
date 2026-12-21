// Sound and vibration for a timer (the physio list's hold timer, 21 Dec), only when its switches are on. Sound is made
// on the phone (no sound file), and only after a tap: phones play sound started by one (as the run timer). An iPhone on
// silent, or a locked screen, gives neither; the screen still shows the time.
export const canBuzz = (): boolean => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
export function buzzNow(p: number | number[]): void {
  try {
    navigator.vibrate?.(p);
  } catch {
    /* no vibration: the screen says it */
  }
}
/** The sound, made on the tap that switches it on. */
export function soundOn(): AudioContext | null {
  try {
    const W = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!W) return null;
    const ctx = new W();
    void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return null;
  }
}
/** One short tone. Phones without Web Audio stay quiet. */
export function tone(ctx: AudioContext): void {
  try {
    void ctx.resume().catch(() => undefined);
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      t = ctx.currentTime;
    o.type = 'sine';
    o.frequency.value = 660;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.15, t + 0.03);
    g.gain.linearRampToValueAtTime(0, t + 0.35);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.4);
  } catch {
    // no sound: the screen still says it
  }
}
