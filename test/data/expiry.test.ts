// The phone's copy is removed after 14 days without the server confirming the sign-in.
import { describe, it, expect, beforeEach, vi } from 'vitest';

function fakeStorage(init: Record<string, string>): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
    clear: () => m.clear(),
  };
}
const cfg = JSON.stringify({ t: 5, data: { v: 3 } });

describe('phone copy expiry', () => {
  beforeEach(() => {
    vi.resetModules();
  });
  it('removes a copy not confirmed for over 14 days', async () => {
    const ls = fakeStorage({
      'plantracker:cfg': cfg,
      'plantracker:who': 'a@example.com',
      'plantracker:seen': String(Date.now() - 15 * 86_400_000),
    });
    vi.stubGlobal('localStorage', ls);
    const sync = await import('../../src/app/lib/sync.ts');
    const docs = await import('../../src/app/lib/docs.ts');
    expect(sync.account).toBe('a@example.com');
    sync.loadPhoneCopy();
    expect(docs.hasPlan()).toBe(false);
    expect(ls.getItem('plantracker:cfg')).toBeNull();
    expect(sync.account).toBe('');
    vi.unstubAllGlobals();
  });
  it('keeps a recent copy, and never removes unsaved changes', async () => {
    const recent = fakeStorage({
      'plantracker:cfg': cfg,
      'plantracker:who': 'a@example.com',
      'plantracker:seen': String(Date.now() - 2 * 86_400_000),
    });
    vi.stubGlobal('localStorage', recent);
    (await import('../../src/app/lib/sync.ts')).loadPhoneCopy();
    expect((await import('../../src/app/lib/docs.ts')).hasPlan()).toBe(true);
    vi.resetModules();
    const unsaved = fakeStorage({
      'plantracker:cfg': cfg,
      'plantracker:who': 'a@example.com',
      'plantracker:pending': '["cfg"]',
      'plantracker:seen': String(Date.now() - 30 * 86_400_000),
    });
    vi.stubGlobal('localStorage', unsaved);
    (await import('../../src/app/lib/sync.ts')).loadPhoneCopy();
    expect((await import('../../src/app/lib/docs.ts')).hasPlan()).toBe(true);
    vi.unstubAllGlobals();
  });
});
