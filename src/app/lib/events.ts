// Change notifications. Anything that changes what is on screen calls emit(); React re-renders through subscribe.
let version = 0;
const listeners = new Set<() => void>();

export function emit(): void {
  version++;
  for (const l of listeners) l();
}
export function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
export const getVersion = (): number => version;
