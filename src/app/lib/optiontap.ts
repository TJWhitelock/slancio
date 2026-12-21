// The timing behind a one-question page's answers (components/ui.tsx OptionList; onboarding redesign, 20 Dec).
/** How long a pick on a one-question page shows its tick before the page moves on. */
export const OPTION_DELAY = 180;
/** A tap keeps the answer at once (`pick`, so its tick shows) and moves on OPTION_DELAY later (`done`). A second tap
 *  while that runs does nothing. `stop` (the list gone: the page left, Back) drops a move on still to come. */
export function optionTap(): {
  tap: <T>(v: T, pick: (v: T) => void, done?: (v: T) => void) => void;
  stop: () => void;
} {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    tap(v, pick, done) {
      if (timer) return;
      pick(v);
      timer = setTimeout(() => {
        timer = null;
        done?.(v);
      }, OPTION_DELAY);
    },
    stop() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
