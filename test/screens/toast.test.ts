// Messages at the bottom: how long they stay. A held message (pointer over it, or its Undo focused from the
// keyboard) waits, but never past the cap, and a hold can never outlive the message it was for: on a phone a tap
// used to start a hold that nothing ended, so every later message stayed up for good.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as ui from '../../src/app/lib/ui.ts';

beforeEach(() => {
  vi.useFakeTimers();
  ui.closeToast();
});
afterEach(() => {
  ui.closeToast();
  vi.useRealTimers();
});

describe('messages', () => {
  it('go after 4 s, or 7 s with Undo', () => {
    ui.toast('Saved');
    vi.advanceTimersByTime(3900);
    expect(ui.toastMsg).toBe('Saved');
    vi.advanceTimersByTime(200);
    expect(ui.toastMsg).toBe('');
    ui.toast('Removed', () => undefined);
    vi.advanceTimersByTime(6900);
    expect(ui.toastMsg).toBe('Removed');
    vi.advanceTimersByTime(200);
    expect(ui.toastMsg).toBe('');
  });
  it('wait while held, then get the time they had left, and at least 2 s', () => {
    ui.toast('Saved');
    ui.holdToast(true, 'pointer');
    vi.advanceTimersByTime(8000);
    expect(ui.toastMsg).toBe('Saved');
    ui.holdToast(false, 'pointer');
    vi.advanceTimersByTime(3900);
    expect(ui.toastMsg).toBe('Saved');
    vi.advanceTimersByTime(200);
    expect(ui.toastMsg).toBe('');
    ui.toast('Saved');
    vi.advanceTimersByTime(3500);
    ui.holdToast(true, 'pointer');
    ui.holdToast(false, 'pointer');
    vi.advanceTimersByTime(1900);
    expect(ui.toastMsg).toBe('Saved');
    vi.advanceTimersByTime(200);
    expect(ui.toastMsg).toBe('');
  });
  it('never stay longer than the cap, even if the hold never ends', () => {
    ui.toast('Saved');
    ui.holdToast(true, 'pointer');
    vi.advanceTimersByTime(ui.TOAST_MAX - 100);
    expect(ui.toastMsg).toBe('Saved');
    vi.advanceTimersByTime(200);
    expect(ui.toastMsg).toBe('');
  });
  it('do not pass a hold on: after the cap, the next message goes on its own time', () => {
    ui.toast('First');
    ui.holdToast(true, 'pointer');
    vi.advanceTimersByTime(ui.TOAST_MAX + 100);
    ui.toast('Second');
    vi.advanceTimersByTime(4100);
    expect(ui.toastMsg).toBe('');
  });
  it('give each new message its own cap', () => {
    ui.toast('First');
    ui.holdToast(true, 'pointer');
    vi.advanceTimersByTime(10_000);
    ui.toast('Second');
    vi.advanceTimersByTime(ui.TOAST_MAX - 100);
    expect(ui.toastMsg).toBe('Second');
    vi.advanceTimersByTime(200);
    expect(ui.toastMsg).toBe('');
  });
  it('end a focus hold when Undo runs, so later messages go on time; "Put back" is only read out', () => {
    ui.toast('Removed', () => undefined);
    ui.holdToast(true, 'focus');
    ui.runUndo();
    // The thing is back on screen, so the message goes and the words are read out (toast plan, 22 Dec).
    expect(ui.toastMsg).toBe('');
    expect(ui.saidMsg).toBe('Put back');
    ui.toast('Saved');
    vi.advanceTimersByTime(4100);
    expect(ui.toastMsg).toBe('');
  });
  it('keep a mouse hold through a refused Undo while the pointer stays, then let go as usual', () => {
    ui.toast('Removed', () => "It has changed since, so it wasn't put back");
    ui.holdToast(true, 'pointer');
    ui.runUndo();
    vi.advanceTimersByTime(6000);
    expect(ui.toastMsg).toBe("It has changed since, so it wasn't put back");
    ui.holdToast(false, 'pointer');
    vi.advanceTimersByTime(4100);
    expect(ui.toastMsg).toBe('');
  });
  it('close at once when Undo puts the thing back, a pointer hold with them', () => {
    ui.toast('Removed', () => undefined);
    ui.holdToast(true, 'pointer');
    ui.runUndo();
    expect(ui.toastMsg).toBe('');
    ui.toast('Next');
    vi.advanceTimersByTime(4100);
    expect(ui.toastMsg).toBe('');
  });
  it('stay while either the pointer or the focus holds them', () => {
    ui.toast('Saved');
    ui.holdToast(true, 'pointer');
    ui.holdToast(true, 'focus');
    ui.holdToast(false, 'pointer');
    vi.advanceTimersByTime(8000);
    expect(ui.toastMsg).toBe('Saved');
    ui.holdToast(false, 'focus');
    vi.advanceTimersByTime(4100);
    expect(ui.toastMsg).toBe('');
  });
  it('end a focus hold when a message without Undo replaces one with it (its Undo button goes)', () => {
    ui.toast('Removed', () => undefined);
    ui.holdToast(true, 'focus');
    ui.toast('Saved');
    vi.advanceTimersByTime(4100);
    expect(ui.toastMsg).toBe('');
  });
  it('can be closed at once, which also ends any hold', () => {
    ui.toast('Saved');
    ui.holdToast(true, 'pointer');
    ui.closeToast();
    expect(ui.toastMsg).toBe('');
    ui.toast('Next');
    vi.advanceTimersByTime(4100);
    expect(ui.toastMsg).toBe('');
  });
});

// Toast plan (22 Dec, owner: Recommended): a confirmation of what is there on screen shows no message; a screen reader
// still hears the same words, from a hidden live region beside the toast.
describe('read out only', () => {
  it('says the words without a message, and clears them after 4 s', () => {
    ui.say('Habit added');
    expect(ui.saidMsg).toBe('Habit added');
    expect(ui.toastMsg).toBe('');
    expect(ui.toastUndo).toBeNull();
    vi.advanceTimersByTime(3900);
    expect(ui.saidMsg).toBe('Habit added');
    vi.advanceTimersByTime(200);
    expect(ui.saidMsg).toBe('');
  });
  it('reads the same words out again when they are said again', () => {
    ui.say('Saved');
    const n = ui.saidN;
    ui.say('Saved');
    expect(ui.saidMsg).toBe('Saved');
    expect(ui.saidN).toBe(n + 1);
  });
  it('closes a message with Undo, whose Undo the new change would make refuse, and leaves one without Undo', () => {
    ui.toast('Removed', () => undefined);
    ui.say('Added');
    expect(ui.toastMsg).toBe('');
    expect(ui.toastUndo).toBeNull();
    ui.toast('Rest over');
    ui.say('Added');
    expect(ui.toastMsg).toBe('Rest over');
  });
  it('says nothing for nothing', () => {
    const n = ui.saidN;
    ui.say('');
    expect(ui.saidN).toBe(n);
  });
});
