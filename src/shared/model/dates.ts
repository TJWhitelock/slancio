// Dates are plain "YYYY-MM-DD" strings in local time, so a day never shifts with time zones.
export const pad = (n: number): string => String(n).padStart(2, '0');
export const iso = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const pd = (s: string): Date => {
  const [y = 1970, m = 1, d = 1] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
export const addD = (s: string, n: number): string => {
  const d = pd(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const diffD = (a: string, b: string): number => Math.round((pd(a).getTime() - pd(b).getTime()) / 864e5);
export const dow = (s: string): number => pd(s).getDay();
export const wkStart = (s: string): string => addD(s, -((dow(s) + 6) % 7));
export const today = (): string => iso(new Date());
/** The earlier or later of two dates. (Math.min and Math.max do not work on date strings.) */
export const earlier = (a: string, b: string): string => (a < b ? a : b);
export const later = (a: string, b: string): string => (a > b ? a : b);
export const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
export const dayName = (n: number): string => DN[((n % 7) + 7) % 7] ?? '';
const FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const dayFull = (n: number): string => FULL[((n % 7) + 7) % 7] ?? '';
export const fmtD = (s: string): string => {
  const d = pd(s);
  return `${dayName(d.getDay())} ${d.getDate()} ${MN[d.getMonth()] ?? ''}`;
};
export const fmtS = (s: string): string => {
  const d = pd(s);
  return `${d.getDate()} ${MN[d.getMonth()] ?? ''}`;
};
export const mins = (s?: string, e?: string): number => {
  if (!s || !e) return 0;
  const [ah = 0, am = 0] = s.split(':').map(Number);
  const [bh = 0, bm = 0] = e.split(':').map(Number);
  return Math.max(0, bh * 60 + bm - ah * 60 - am);
};
/** Minutes as people say them: "45 min", "1 h", "1 h 15 min". */
export function hm(m: number): string {
  const t = Math.round(m),
    h = Math.floor(t / 60),
    r = t % 60;
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`;
}
export const num = (v: unknown): number | null => {
  const n = parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
};
export const uid = (): string => `x${Math.random().toString(36).slice(2, 9)}`;
export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
export const stlb = (kg: number): string => {
  const lb = kg * 2.20462,
    st = Math.floor(lb / 14);
  return `${st} st ${Math.round(lb - st * 14)} lb`;
};

/** Whole years on a day ("YYYY-MM-DD") from a month of birth ("YYYY-MM"): a birthday counts from the first of its
 *  month. */
export function ageFrom(born: string, day: string): number {
  const [by, bm] = born.split('-').map(Number) as [number, number],
    [y, m] = day.split('-').map(Number) as [number, number];
  return y - by - (m < bm ? 1 : 0);
}
