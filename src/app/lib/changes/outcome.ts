// What a change reports back. The changes never touch the screen; the caller decides what to show.
export type Outcome = { ok: true } | { ok: false; problem: string };
export const done: Outcome = { ok: true };
export const refuse = (problem: string): Outcome => ({ ok: false, problem });
