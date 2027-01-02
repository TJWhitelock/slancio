// Set-up audit, 1 Jan (batch A), M8: "Weight training sessions a week" went to 3 with two days to lift, the programme
// line said "3 days", and only Next said no. The count now stops at the days picked, said under it. Made-up people only.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { both, freshEach } from '../setupd/helpers.ts';

freshEach();
describe('M8: no more weight training sessions than days to lift', () => {
  it('Saturday and Sunday: up to 2, said', () => {
    const d = both({ liftAvail: [6, 0], lifts: 2 });
    expect(F.liftMax(d)).toBe(2);
    expect(F.liftsLine(d)).toBe('Exactly this many each week. Up to 2: one a day on the days you could lift.');
  });
  it('no days picked yet: the level’s most, nothing more said', () => {
    const d = both({ liftAvail: [], lifts: null });
    expect(F.liftMax(d)).toBe(F.quickMax(d));
    expect(F.liftsLine(d)).toBe('Exactly this many each week.');
  });
});
