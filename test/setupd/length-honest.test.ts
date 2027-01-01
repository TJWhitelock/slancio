// Set-up audit C22 (1 Jan): the length picked is honest. Before a length is picked, "How long" says plainly how long
// workouts can be with these answers when the longest can't be reached (weekly sets spread over the days), so 60 min is
// never picked for a 45 to 50 minute workout unseen. Made-up people; the clock is pinned.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { freshEach } from './helpers.ts';

freshEach();
const lifter = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'muscle',
  lifts: 3,
  liftAvail: [1, 3, 5],
  ...o,
});

describe('How long says what you get', () => {
  it('before picking: the longest these answers reach', () => {
    const line = F.liftMinsLine(lifter()) ?? '';
    expect(line).toMatch(
      /^Sets how many exercises and sets each workout has\. With your answers, workouts last about \d+( to \d+)? min at most\.$/,
    );
  });
  it('after picking a length they can’t fill: the same figure and why', () => {
    expect(F.liftMinsLine(lifter({ liftMins: 75 })) ?? '').toMatch(
      /About \d+( to \d+)? min, as your weekly sets are spread over 3 days\./,
    );
  });
});
