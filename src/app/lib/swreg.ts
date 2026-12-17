// Installing the service worker (reminders and the offline copy) under Trusted Types (17 Dec). The site's security
// policy refuses plain text anywhere it could become running code, and a service worker's address is one of those
// places, so Chrome and Edge refused the install and reminders never started. One named policy, allowed by name in
// the site's policy (src/worker/headers.ts), approves exactly "/sw.js" and nothing else. Browsers without Trusted
// Types take the address as it is.

export const SW_URL = '/sw.js';
/** The policy's name: the only one the site's security policy allows. */
export const SW_POLICY = 'slancio-sw';

interface Policy {
  createScriptURL(u: string): unknown;
}
interface Factory {
  createPolicy(name: string, rules: { createScriptURL(u: string): string }): Policy;
}
let policy: Policy | undefined;

/** The service worker's address, approved by the policy where the browser has Trusted Types (a TrustedScriptURL,
 *  which register() takes where it takes a string). */
export function swScriptUrl(): string | object {
  const tt = (globalThis as { trustedTypes?: Factory }).trustedTypes;
  if (!tt?.createPolicy) return SW_URL;
  policy ??= tt.createPolicy(SW_POLICY, {
    createScriptURL: (u) => {
      if (u !== SW_URL) throw new TypeError('Only the service worker can be approved.');
      return u;
    },
  });
  return policy.createScriptURL(SW_URL) as object;
}

/** Installs the service worker: on https, or on this computer (localhost) for testing. */
export function registerSw(): void {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
  // A failure shows on the Reminders page ("Couldn't start reminders on this phone"): the service worker never
  // becomes ready there.
  // Said in the console too, so a failure can be found (the policy refused, or the install itself).
  try {
    navigator.serviceWorker.register(swScriptUrl() as string, { scope: '/' }).catch((e: unknown) => {
      console.warn('Slancio: the service worker could not be installed.', e);
    });
  } catch (e) {
    console.warn('Slancio: the service worker could not be installed.', e);
  }
}
