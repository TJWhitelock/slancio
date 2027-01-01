// Set-up audit C18 (1 Jan): a reload part-way through set-up said "Combined with changes from your other device." on a
// phone with no other device: the account's copy was this phone's own save, sent just before the reload. A merge that
// brings nothing this phone didn't have, with no clash, says nothing; one that brings something still says so.
import { describe, expect, it } from 'vitest';
import { nothingNew } from '../../src/app/lib/sync.ts';

describe('a merge that brings nothing new', () => {
  it('says nothing: the merged copy is this phone’s, and nothing clashed', () => {
    const mine = { settings: { name: 'Jo', track: { habits: true } }, habits: [{ k: 'a' }] };
    expect(nothingNew(mine, structuredClone(mine), 0)).toBe(true);
  });
  it('says so when the other copy brought something, or something clashed', () => {
    const mine = { settings: { name: 'Jo' } };
    expect(nothingNew(mine, { settings: { name: 'Jo', look: 'sage' } }, 0)).toBe(false);
    expect(nothingNew(mine, structuredClone(mine), 1)).toBe(false);
  });
});
