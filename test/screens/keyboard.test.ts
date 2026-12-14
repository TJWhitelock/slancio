// The on-screen keyboard and the sheet (13 Dec): how much of the screen's bottom the keyboard covers, where the
// browser lays it over the page (iPhone Safari, and Android Chrome since 108), and where what shows starts.
import { describe, expect, it } from 'vitest';
import { keyboardInset, keyboardTop } from '../../src/app/lib/keyboard.ts';

const vv = (height: number, offsetTop = 0, scale = 1) => ({ height, offsetTop, scale });

describe('keyboardInset', () => {
  it('no keyboard: nothing covered', () => {
    expect(keyboardInset(844, vv(844))).toBe(0);
  });
  it('a keyboard over the bottom (the page not shrunk): what it covers', () => {
    expect(keyboardInset(844, vv(508))).toBe(336);
  });
  it('the page scrolled up under the keyboard: still only what is covered below what shows', () => {
    expect(keyboardInset(844, vv(508, 100))).toBe(236);
  });
  it('the page already shrunk for the keyboard (Android Chrome): nothing more', () => {
    expect(keyboardInset(508, vv(508))).toBe(0);
  });
  it('zoomed in with two fingers: not a keyboard, so nothing', () => {
    expect(keyboardInset(844, vv(400, 0, 2))).toBe(0);
  });
  it('a sliver (a browser bar moving, rounding): not a keyboard', () => {
    expect(keyboardInset(844, vv(800))).toBe(0);
  });
  it('no visualViewport (an old browser): nothing', () => {
    expect(keyboardInset(844, undefined)).toBe(0);
  });
});

describe('keyboardTop', () => {
  it('the page scrolled up under the keyboard: what shows starts that far down', () => {
    expect(keyboardTop(844, vv(480, 300))).toBe(300);
  });
  it('scrolled up by the keyboard’s whole height (iPhone, often): it starts that far down, and covers nothing below (review r2)', () => {
    expect(keyboardTop(844, vv(480, 364))).toBe(364);
    expect(keyboardInset(844, vv(480, 364))).toBe(0);
    expect(keyboardTop(844, vv(480, 330))).toBe(330);
    expect(keyboardInset(844, vv(480, 330))).toBe(34);
  });
  it('no keyboard: 0, wherever the page is (a pinch-zoomed pan is not the sheet’s business)', () => {
    expect(keyboardTop(844, vv(844))).toBe(0);
    expect(keyboardTop(844, vv(400, 200, 2))).toBe(0);
  });
});
