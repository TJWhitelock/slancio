// Set-up audit M3 (1 Jan): About you says every gap at once (name, sex, born), not one after another.
import { describe, expect, it } from 'vitest';
import { aboutProblems, type FirstRun } from '../../src/app/lib/firstrun.ts';

const empty: FirstRun = {
  first: '',
  last: '',
  handle: '',
  sex: '',
  born: '',
  areas: { exercise: false, diet: false, study: false, planner: false },
  pic: null,
};
describe('About you, every gap at once', () => {
  it('name, sex and born together, in screen order', () => {
    expect(aboutProblems(empty).map((p) => p.field)).toEqual(['first', 'sex', 'born']);
  });
  it('only what is missing', () => {
    expect(aboutProblems({ ...empty, first: 'Jo', born: '1990-01' }).map((p) => p.field)).toEqual(['sex']);
  });
});
