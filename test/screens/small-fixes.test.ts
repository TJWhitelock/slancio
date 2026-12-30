// Small fixes (11 Dec): the privacy page says how long Cloudflare's database recovery can still hold erased data.
// Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { useDocs } from '../fixtures.ts';

let Privacy: FunctionComponent;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/privacy.tsx', import.meta.url))
  )) as Record<string, FunctionComponent>;
  Privacy = m.Privacy as FunctionComponent;
});

/** The page's words, without the markup. */
const words = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ');

describe('privacy page: erased data and the database’s own recovery', () => {
  it('says erased data can stay in Cloudflare’s database recovery for up to about 30 days, in How long', () => {
    useDocs({});
    const page = words(renderToStaticMarkup(createElement(Privacy)));
    const howLong = page.slice(page.indexOf('How long'), page.indexOf('Your choices'));
    expect(howLong).toMatch(
      /Once your data is erased, Cloudflare's database recovery \(D1 Time Travel\) can keep it for up to about 30 days before it is gone everywhere\./,
    );
  });
});
