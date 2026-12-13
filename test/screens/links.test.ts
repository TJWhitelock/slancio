// Every link between the project's own files points at a file that exists, so a moved or deleted doc can't leave
// a dead reference behind in the docs, code comments, scripts, hooks or error messages.
import { type Dirent, existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const SKIP = /(^|\/)(node_modules|dist|dist-worker|\.git|\.wrangler|test-results|playwright-report)(\/|$)/;
const BINARY = /\.(png|jpe?g|gif|ico|webp|woff2?|ttf|zip|gz|tgz|pdf)$/i;

/** Every text file in the project, including ones with no extension (hooks, Dockerfile, CODEOWNERS). */
function projectFiles(): string[] {
  return (readdirSync(ROOT, { recursive: true, withFileTypes: true }) as Dirent[])
    .filter((d) => d.isFile())
    .map((d) =>
      join(d.parentPath, d.name)
        .slice(ROOT.length + 1)
        .split('\\')
        .join('/'),
    )
    .filter(
      (f) => !SKIP.test(f) && !BINARY.test(f) && !f.endsWith('package-lock.json') && f !== 'test/screens/links.test.ts',
    )
    .filter((f) => !readFileSync(join(ROOT, f)).includes(0));
}

/** Paths, relative to the project, that a file refers to: markdown links (inline and reference style) in .md files,
 *  and any mention of a file under docs/ in any file. Web links and #anchors within a page are not files. */
function references(file: string, text: string): string[] {
  const found: string[] = [];
  const add = (raw: string, relativeTo: string): void => {
    let p = raw.trim().replace(/^<|>$/g, '');
    if (!p || p.startsWith('#') || /^[a-z][\w+.-]*:/i.test(p)) return;
    p = p.split('#')[0] ?? '';
    try {
      p = decodeURIComponent(p);
    } catch {
      /* keep it as written */
    }
    found.push(p.startsWith('/') ? normalize(p.slice(1)) : normalize(join(relativeTo, p)));
  };
  let plain = text;
  if (file.endsWith('.md')) {
    const prose = text.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, ''); // code blocks are examples, not links
    const inline = /\]\(\s*(<[^>]*>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g,
      refStyle = /^\s{0,3}\[[^\]]+\]:\s*(<[^>]*>|\S+)/gm;
    for (const m of prose.matchAll(inline)) add(m[1] ?? '', dirname(file));
    for (const m of prose.matchAll(refStyle)) add(m[1] ?? '', dirname(file));
    plain = prose.replace(inline, '').replace(refStyle, ''); // mentions in the rest of the text
  }
  for (const m of plain.matchAll(/(?<![\w/.-])((?:\.{1,2}\/)*)docs\/[\w./-]+\.md/g))
    add(m[0], m[1] ? dirname(file) : '.');
  return [...new Set(found)];
}

describe('links between the project files', () => {
  it('only point at files that exist', () => {
    const dead = projectFiles().flatMap((f) =>
      references(f, readFileSync(join(ROOT, f), 'utf8'))
        .filter((r) => !existsSync(join(ROOT, r)))
        .map((r) => `${f} → ${r}`),
    );
    expect(dead).toEqual([]);
  });
  it('reads every way a link can be written, and ignores what is not a link', () => {
    const md = [
      '[a](docs/one.md) [b](./two.md "Title") [c](<three files.md>) [d](/docs/four.md#part)',
      '[e](https://example.com/x.md) [f](#here) [g](docs/five%20b.md)',
      '[ref]: ../six.md',
      '```',
      '[not](docs/in-code.md)',
      '```',
    ].join('\n');
    expect(references('docs/page.md', md).sort()).toEqual(
      [
        'docs/docs/one.md',
        'docs/two.md',
        'docs/three files.md',
        'docs/four.md',
        'docs/docs/five b.md',
        'six.md',
      ].sort(),
    );
    expect(references('.githooks/pre-commit', 'echo "see docs/guide.md or ../docs/other.md"')).toEqual([
      'docs/guide.md',
      'docs/other.md',
    ]);
  });
});
