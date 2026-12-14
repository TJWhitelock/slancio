// Stand-ins for the browser's notification and push parts (push needs a real site); used by the reminders tests.
/** Stand-ins for notifications and push. `perm` is what the permission prompt answers. */
export const fakePush = (perm: string) => {
  const w = window as unknown as Record<string, unknown>;
  // Like a real browser, the subscription (and the permission) outlive a reload. Flags set by a test before reloading
  // stand in for the browser renewing the subscription (__renew) or it having been made with an old site key (__oldkey).
  type Saved = { endpoint: string; p256dh: string; auth: string; key: string };
  const fromB64u = (t: string) =>
    Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)), (c) =>
      c.charCodeAt(0),
    );
  const make = (v: Saved) => ({
    endpoint: v.endpoint,
    options: { applicationServerKey: fromB64u(v.key).buffer },
    toJSON: () => ({ keys: { p256dh: v.p256dh, auth: v.auth } }),
    unsubscribe: async () => {
      log.push('unsubscribe');
      cur = null;
      sessionStorage.removeItem('__sub');
      return true;
    },
  });
  const stored = sessionStorage.getItem('__sub');
  const saved: Saved | null = stored ? JSON.parse(stored) : null;
  if (saved && sessionStorage.getItem('__renew')) saved.endpoint += 'renewed';
  if (saved && sessionStorage.getItem('__oldkey')) saved.key = `B${'A'.repeat(86)}`;
  sessionStorage.removeItem('__renew');
  sessionStorage.removeItem('__oldkey');
  if (saved) sessionStorage.setItem('__sub', JSON.stringify(saved));
  let cur: unknown = saved ? make(saved) : null;
  const log: string[] = [];
  w.__push = log;
  const b64u = (b: ArrayBuffer) =>
    btoa(String.fromCharCode(...new Uint8Array(b)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  const pushManager = {
    getSubscription: async () => cur,
    subscribe: async (o: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }) => {
      log.push(`subscribe ${o.userVisibleOnly} ${o.applicationServerKey.length}`);
      const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
      const p256dh = b64u(await crypto.subtle.exportKey('raw', (k as CryptoKeyPair).publicKey));
      const auth = b64u(crypto.getRandomValues(new Uint8Array(16)).buffer);
      const v = {
        endpoint: `https://fcm.googleapis.com/fcm/send/e2e${Math.random().toString(36).slice(2)}`,
        p256dh,
        auth,
        key: b64u(o.applicationServerKey.buffer as ArrayBuffer),
      };
      sessionStorage.setItem('__sub', JSON.stringify(v));
      cur = make(v);
      return cur;
    },
  };
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { ready: Promise.resolve({ pushManager }), register: async () => ({}), addEventListener() {} },
  });
  const N = {
    permission: sessionStorage.getItem('__perm') ?? 'default',
    requestPermission: async () => {
      N.permission = perm;
      if (perm !== 'default') sessionStorage.setItem('__perm', perm);
      return perm;
    },
  };
  w.Notification = N;
  w.PushManager ??= () => undefined;
};
