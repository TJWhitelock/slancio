// Installing the service worker under Trusted Types (17 Dec): one named policy approves exactly "/sw.js".
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CSP } from '../../src/worker/headers.ts';

type Rules = { createScriptURL(u: string): string };
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('the service worker address under Trusted Types', () => {
  it('goes through the one policy the site allows, which approves only /sw.js', async () => {
    const made: { name: string; rules: Rules }[] = [];
    vi.stubGlobal('trustedTypes', {
      createPolicy: (name: string, rules: Rules) => {
        made.push({ name, rules });
        return { createScriptURL: (u: string) => ({ trusted: rules.createScriptURL(u) }) };
      },
    });
    const { swScriptUrl, SW_POLICY, SW_URL } = await import('../../src/app/lib/swreg.ts');
    expect(swScriptUrl()).toEqual({ trusted: '/sw.js' });
    // Made once, however often it's asked for (a second policy of the same name would be refused).
    swScriptUrl();
    expect(made.map((m) => m.name)).toEqual([SW_POLICY]);
    expect(SW_URL).toBe('/sw.js');
    for (const bad of ['/sw.js?x', 'https://example.com/sw.js', '/assets/main.js', ''])
      expect(() => made[0]?.rules.createScriptURL(bad)).toThrow(TypeError);
    // The name is the one the site's security policy lists.
    expect(CSP).toContain(`trusted-types ${SW_POLICY}`);
  });
  it('is the plain address in a browser without Trusted Types', async () => {
    vi.stubGlobal('trustedTypes', undefined);
    const { swScriptUrl } = await import('../../src/app/lib/swreg.ts');
    expect(swScriptUrl()).toBe('/sw.js');
  });
});
