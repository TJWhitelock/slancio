// Stage 3's comments: what a comment may hold (shared/social.ts commentText), checked the same on the phone and the
// server. One paragraph, 280 characters at most, no links of any kind and no @. Made-up text only.
import { describe, expect, it } from 'vitest';
import { COMMENT_MAX, commentText } from '../../src/shared/social.ts';

describe('a comment', () => {
  it('is kept as written, made one paragraph and trimmed', () => {
    expect(commentText('Strong session!')).toBe('Strong session!');
    expect(commentText('  New best\non squat?  💪 ')).toBe('New best on squat? 💪');
    expect(commentText('Nice​ one')).toBe('Nice one');
    expect(commentText('a'.repeat(COMMENT_MAX))).toBe('a'.repeat(COMMENT_MAX));
    // Emoji count as one each.
    expect(commentText('💪'.repeat(COMMENT_MAX))).not.toBeNull();
    // Ordinary words with dots and numbers are fine.
    expect(commentText('Ran 5.2 km. Felt good... next time 6?')).not.toBeNull();
    expect(commentText('Part A done. On to Part B')).not.toBeNull();
    // Sentences whose next word is also a web ending (review r1): fine.
    for (const v of [
      'Well done. So proud of you',
      'Great run. It looks hard',
      'Nice. Me too!',
      'Lovely. Club night?',
      'Same time. To be fair it rained',
      'Brilliant. Co-op run after?',
      'Strong. Info for next week: rest',
      'e.g. squats, then 5.2 km',
      'At 7 a.m. again',
      // No space after the full stop (review r2): still fine.
      'Great session.tomorrow again',
      'Done.nice one',
      'well done.see you sat',
      'Great job.So proud',
      'Legs day.Top effort',
      'Good effort. De-load week next?',
      'Easy. Eu… actually not easy',
    ])
      expect(commentText(v), v).toBe(v);
  });
  it('is refused when empty, too long or not text', () => {
    for (const v of ['', '   ', '⠀ㅤ', 'a'.repeat(COMMENT_MAX + 1), 42, null, ['hi']])
      expect(commentText(v), JSON.stringify(v)).toBeNull();
  });
  it('never holds a link, however it is written', () => {
    for (const v of [
      'see https://example.com/x',
      'http://x.y',
      'go to www.example.org',
      'example.com is great',
      'example . com',
      'example[.]com',
      'example dot com',
      'EXAMPLE.CO.UK',
      'my site shop.app',
      'ftp://files',
      'ｅｘａｍｐｌｅ．ｃｏｍ',
      'goo.gl/abc',
      'bit.do/x',
      'short goo.gl',
      'evil。com',
      'evil｡com',
      'evil[.]top',
      'evil (.) net',
      'Example . NET',
      'see 日本.com',
      'evil[dot]com',
      'evil(dot)com',
      'my page on site.club',
    ])
      expect(commentText(v), v).toBeNull();
  });
  it('never holds an @: no mentions, nothing that looks like an email', () => {
    for (const v of ['@sam_p nice', 'mail me at a@b', 'fullwidth ＠sam', 'small ﹫sam'])
      expect(commentText(v), v).toBeNull();
  });
});
