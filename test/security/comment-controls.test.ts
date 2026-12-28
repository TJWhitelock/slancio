// Security A-11 (28 Dec audit): a comment kept control characters other than white space (U+0001, the escape
// character, the C1 range and the like), which display names already remove. They now become a space, then fold with
// the white space around them, as a line break does.
import { describe, expect, it } from 'vitest';
import { checkComment, commentText } from '../../src/shared/social.ts';

describe('comments keep no control characters', () => {
  it('C0 controls become a space', () => {
    expect(commentText('a\u0001b\u001bc')).toBe('a b c');
  });
  it('DEL and the C1 range become a space', () => {
    expect(commentText('a\u007fb\u0080c\u0085d\u009fe')).toBe('a b c d e');
  });
  it('and fold with the spaces around them', () => {
    expect(commentText('well \u0007 done')).toBe('well done');
  });
  it('a comment of nothing else is empty', () => {
    expect(checkComment('\u0001\u0002\u009f')).toBe('empty');
  });
  it('ordinary text is unchanged', () => {
    expect(commentText('Great run, well done!')).toBe('Great run, well done!');
  });
});
