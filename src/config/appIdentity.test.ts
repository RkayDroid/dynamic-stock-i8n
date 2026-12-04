import { describe, expect, it } from 'vitest';
import { WATCHLISTS_STORAGE_KEY } from '../data/watchlistStore.ts';
import { APP_IDENTITY } from './appIdentity.ts';
import { escapeHtml, fillHtmlPlaceholders, readAppIdentity, type AppIdentity } from './appManifest.ts';

/** Read as text through Vite (like the fixture guard), so the check sees exactly what ships. */
const RAW = import.meta.glob<string>(['/src/**/*.{ts,tsx,css}', '/index.html', '/package.json'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const manifest = () => JSON.parse(RAW['/package.json']) as Record<string, unknown>;

const SAMPLE: AppIdentity = {
  packageName: 'pkg',
  version: '1.2.3',
  title: 'Stocks & <Co>',
  shortTitle: 'Stocks',
  description: 'Say "hi"',
  storageNamespace: 'stocks',
};

describe('APP_IDENTITY', () => {
  it('is what package.json says (injected by vite.config.ts)', () => {
    expect(APP_IDENTITY).toEqual(readAppIdentity(manifest()));
    expect(APP_IDENTITY.packageName).toBe(manifest().name);
  });

  it('is the only place the name is spelled: no source file or index.html hard-codes it', () => {
    const names = [APP_IDENTITY.title, APP_IDENTITY.shortTitle, APP_IDENTITY.packageName];
    const offenders = Object.entries(RAW)
      .filter(([file, text]) => file !== '/package.json' && names.some((name) => text.includes(name)))
      .map(([file]) => file);
    expect(Object.keys(RAW).length).toBeGreaterThan(100); // the glob really reached the sources
    expect(offenders).toEqual([]);
  });

  it('fills index.html from placeholders', () => {
    const html = RAW['/index.html'];
    expect(html).toContain('<title>%APP_TITLE%</title>');
    expect(fillHtmlPlaceholders(html, APP_IDENTITY)).toContain(`<title>${escapeHtml(APP_IDENTITY.title)}</title>`);
  });

  it('keeps the storage key existing watchlists are saved under', () => {
    // Changing app.storageNamespace orphans every saved watchlist — do it only with a migration.
    expect(WATCHLISTS_STORAGE_KEY).toBe('market-watch.watchlists.v1');
  });
});

describe('readAppIdentity', () => {
  const valid = {
    name: 'pkg',
    version: '1.2.3',
    description: ' Say "hi" ',
    app: { title: 'Stocks & <Co>', shortTitle: 'Stocks', storageNamespace: 'stocks' },
  };

  it('reads the npm fields and the "app" block, trimmed', () => {
    expect(readAppIdentity(valid)).toEqual(SAMPLE);
  });

  it.each([
    [{ ...valid, name: '' }, '"name"'],
    [{ ...valid, description: undefined }, '"description"'],
    [{ ...valid, app: undefined }, '"app"'],
    [{ ...valid, app: { ...valid.app, title: 3 } }, '"app.title"'],
    [{ ...valid, app: { ...valid.app, storageNamespace: ' ' } }, '"app.storageNamespace"'],
  ])('names the missing field (%#)', (bad, field) => {
    expect(() => readAppIdentity(bad)).toThrow(field);
  });

  it('rejects a non-object', () => {
    expect(() => readAppIdentity([])).toThrow('not an object');
  });
});

describe('fillHtmlPlaceholders', () => {
  it('substitutes known placeholders, HTML-escaped, and leaves others alone', () => {
    expect(
      fillHtmlPlaceholders('<title>%APP_TITLE%</title><meta content="%APP_DESCRIPTION%">%APP_NOPE% %APP_VERSION%', SAMPLE),
    ).toBe('<title>Stocks &amp; &lt;Co&gt;</title><meta content="Say &quot;hi&quot;">%APP_NOPE% 1.2.3');
  });
});
