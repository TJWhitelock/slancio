// The on-screen keyboard and the sheet (13 Dec: on Android the keyboard hid the weigh-in box).
// iPhone Safari, and Android Chrome since version 108, lay the keyboard over the page: the page keeps its size and only
// the visual viewport (the part on screen) shrinks, and the page may scroll up under it. While a sheet is open, --kbt
// and --kb are how far the part on screen starts below the page's top and ends above its bottom, so the sheet sits in
// exactly that part (styles.css .sheet), its header and Save included. The field in use is then brought into view
// inside the sheet. (The page itself is not resized for the keyboard: that would lift every fixed bar, the tabs and
// the + button too, over it. Review r1.)

/** What the visual viewport says (the part of the page on screen). */
interface Seen {
  height: number;
  offsetTop: number;
  scale: number;
}
/** Below this, a change is a browser bar moving or rounding, not a keyboard. */
const SLIVER = 60;
/** Said on window when the sheet moves for the keyboard (the toast places itself again). */
export const KEYBOARD_MOVED = 'slancio:keyboard';

/** The keyboard is up: the part on screen is more than a sliver shorter than the page (not zoomed in with two
 *  fingers, which shrinks it too). Wherever the page has scrolled to under it (review r2: iPhone often scrolls the
 *  page up by the keyboard's whole height, so the bottom of the page is all on screen). */
export const keyboardUp = (inner: number, vv: Seen | undefined | null): vv is Seen =>
  !!vv && Math.abs(vv.scale - 1) <= 0.01 && inner - vv.height > SLIVER;
/** How many CSS pixels at the bottom of the page the keyboard covers (0 with no keyboard, or the page scrolled up
 *  under it by the keyboard's height). */
export function keyboardInset(inner: number, vv: Seen | undefined | null): number {
  return keyboardUp(inner, vv) ? Math.max(0, Math.round(inner - vv.height - vv.offsetTop)) : 0;
}
/** Where the part on screen starts, while the keyboard is up (the page scrolled under it); 0 otherwise. */
export function keyboardTop(inner: number, vv: Seen | undefined | null): number {
  return keyboardUp(inner, vv) ? Math.max(0, Math.round(vv.offsetTop)) : 0;
}

/** Keeps --kbt and --kb up to date while a sheet is open, and the field in use in view, for as long as the page is
 *  open. At most once a frame. */
export function watchKeyboard(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement.style;
  let top = 0,
    bottom = 0,
    up = false,
    frame = 0;
  const inView = (): void => {
    const el = document.activeElement;
    if (el instanceof HTMLElement && el.closest('.sheet') && el.matches('input, textarea, select'))
      el.scrollIntoView({ block: 'nearest' });
  };
  const apply = (): void => {
    frame = 0;
    // Only for the open sheet (not one closing), and only while a field in it is being typed in: otherwise 0, so a
    // keyboard that closed without telling (an app on the home screen) never leaves the next sheet floating.
    const el = document.activeElement,
      typing =
        !!document.querySelector('#sheet.on:not(.out)') &&
        el instanceof HTMLElement &&
        !!el.closest('#sheet') &&
        el.matches('input, textarea, select'),
      nowUp = typing && keyboardUp(window.innerHeight, vv),
      b = nowUp ? keyboardInset(window.innerHeight, vv) : 0,
      t = nowUp ? keyboardTop(window.innerHeight, vv) : 0;
    if (b === bottom && t === top && nowUp === up) return;
    // The field is brought into view when the keyboard comes up or covers more, not each time the page scrolls under
    // it (that would fight a finger moving the page).
    const show = nowUp && (!up || b > bottom);
    top = t;
    bottom = b;
    up = nowUp;
    root.setProperty('--kbt', `${t}px`);
    root.setProperty('--kb', `${b}px`);
    window.dispatchEvent(new Event(KEYBOARD_MOVED));
    if (show) requestAnimationFrame(inView);
  };
  const update = (): void => {
    if (!frame) frame = requestAnimationFrame(apply);
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  // A keyboard that closes without a resize (an app on the home screen, the phone turned, the app left and back).
  for (const e of ['resize', 'orientationchange', 'pageshow', 'focusout'] as const) window.addEventListener(e, update);
  document.addEventListener('visibilitychange', update);
  // A field chosen while the keyboard is already up: into view (once). Any focus change is also a moment to look again.
  document.addEventListener('focusin', () => {
    if (up) requestAnimationFrame(inView);
    update();
  });
  update();
}
