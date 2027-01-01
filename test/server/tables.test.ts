// Delete all my data erases only from tables that are there (31 Dec): a step runs only when every table it names is
// there, matched as a whole word, so a table named inside another's name (posts in posts_gone, remind in remind_stamp)
// never stops or lets through the wrong step. Made-up names only.
import { describe, expect, it } from 'vitest';
import { stepRuns } from '../../src/worker/tables.ts';

const known = ['posts', 'posts_gone', 'kudos', 'remind', 'remind_stamp', 'lists', 'list_items', 'sent'];
describe('which delete steps run', () => {
  it('a step naming a table not there is skipped; one naming only tables there runs', () => {
    const there = new Set(['posts', 'kudos', 'remind']);
    expect(stepRuns('DELETE FROM posts WHERE owner = ?', known, there)).toBe(true);
    expect(
      stepRuns('DELETE FROM kudos WHERE (giver = ? OR pid IN (SELECT pid FROM posts WHERE owner = ?))', known, there),
    ).toBe(true);
    expect(stepRuns('DELETE FROM posts_gone WHERE owner = ?', known, there)).toBe(false);
    expect(stepRuns('DELETE FROM remind_stamp WHERE user = ?', known, there)).toBe(false);
    expect(stepRuns('DELETE FROM remind WHERE user = ?', known, there)).toBe(true);
    expect(stepRuns('DELETE FROM lists WHERE owner = ?', known, there)).toBe(false);
  });
  it('a table whose name starts another’s doesn’t stop the longer one’s step', () => {
    const there = new Set(['posts_gone', 'remind_stamp', 'list_items']);
    expect(stepRuns('DELETE FROM posts_gone WHERE owner = ?', known, there)).toBe(true);
    expect(stepRuns('DELETE FROM remind_stamp WHERE user = ?', known, there)).toBe(true);
    expect(stepRuns('UPDATE list_items SET by = NULL WHERE by = ?', known, there)).toBe(true);
  });
  it('a word that is a column, not a table, in a step stops it only if that table is missing too', () => {
    // list_members has a `sent` column; the reminders' `sent` table is another thing.
    const there = new Set(['list_items']);
    expect(stepRuns('UPDATE list_items SET by = NULL WHERE by = ?', known, there)).toBe(true);
    expect(stepRuns('DELETE FROM sent WHERE user = ?', known, there)).toBe(false);
  });
  it('the steps Delete all my data runs name only tables it knows', async () => {
    const { eraseSocial } = await import('../../src/worker/socialdb.ts');
    const { eraseLists } = await import('../../src/worker/listsdb.ts');
    const { SOCIAL_TABLES } = await import('../../src/worker/socialdb.ts');
    const { LIST_TABLES } = await import('../../src/worker/listsdb.ts');
    const { PUSH_TABLES } = await import('../../src/worker/push.ts');
    const { tablesOf } = await import('../../src/worker/tables.ts');
    const all = ['docs', ...tablesOf(PUSH_TABLES), ...tablesOf(SOCIAL_TABLES), ...tablesOf(LIST_TABLES)];
    // With every table there, every step runs.
    for (const [sql] of [...eraseSocial('u', 'o', 1), ...eraseLists('u')])
      expect(stepRuns(sql, all, new Set(all)), sql).toBe(true);
  });
});
