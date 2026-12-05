// Light and dark mode follow the phone. The accent colour comes from the plan settings.
import { ACC } from '../../shared/model/defaults.ts';
import { cfg } from './docs.ts';

export function isDark(): boolean {
  const t = document.documentElement.getAttribute('data-theme');
  return t === 'dark' || (t !== 'light' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches);
}
export function applyAccent(): void {
  const a = ACC[cfg().settings.accent] ?? ACC.plum,
    v = isDark() ? a.d : a.l,
    st = document.documentElement.style;
  st.setProperty('--accent', v[0]);
  st.setProperty('--accent-soft', v[1]);
  st.setProperty('--accent-ink', v[2]);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark() ? '#17131c' : '#f3f1f6');
}
