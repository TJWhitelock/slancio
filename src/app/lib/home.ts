// Wording helpers for Today and Progress: the greeting and signed changes. Pure.

export const greeting = (hour: number): string =>
  hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

/** A change with its sign: "+0.5 cm", "−1.2 cm" (a real minus sign) or "No change". */
export function signed(v: number, unit: string, dp = 1): string {
  const c = Math.round(v * 10 ** dp) / 10 ** dp;
  return c === 0 ? 'No change' : (c < 0 ? '−' : '+') + Math.abs(c) + unit;
}
