// Security E-06 (28 Dec audit): CodeQL analysed the code but not the workflows, which are the deploy chain, so an
// injection, permission or trigger mistake in a later edit to a workflow would not be flagged. It now analyses both.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const codeql = readFileSync('.github/workflows/codeql.yml', 'utf8');

describe('CodeQL', () => {
  it('analyses the workflows as well as the code, with the extended security queries', () => {
    const langs = codeql
      .match(/^\s+languages: (.+)$/m)?.[1]
      ?.split(',')
      .map((l) => l.trim());
    expect(langs?.sort()).toEqual(['actions', 'javascript-typescript']);
    expect(codeql).toMatch(/^\s+queries: security-extended$/m);
  });
});
