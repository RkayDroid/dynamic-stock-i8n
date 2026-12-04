/**
 * The app's identity — package name, display title, storage namespace — read from ONE place:
 * `package.json`. Its `name` / `version` / `description` are the standard npm fields; the rest
 * lives under its `"app"` key:
 *
 *   "app": { "title": "…", "shortTitle": "…", "storageNamespace": "…" }
 *
 * `vite.config.ts` turns the manifest into {@link AppIdentity} with {@link readAppIdentity} and
 * hands it to the app (as `__APP_IDENTITY__`, see `appIdentity.ts`) and to `index.html`
 * (`%APP_TITLE%`, `%APP_DESCRIPTION%`). Nothing else spells the name: `appIdentity.test.ts`
 * fails if a source file or `index.html` does.
 *
 * Pure and dependency-free so the Node-side Vite config can import it too.
 */
export interface AppIdentity {
  /** npm package name (`package.json` → `name`). */
  packageName: string;
  version: string;
  /** Full product name: page heading and browser tab. */
  title: string;
  /** Short form for tight spots. */
  shortTitle: string;
  /** One-line description (`<meta name="description">`). */
  description: string;
  /**
   * Prefix of every key the app writes to `localStorage` (e.g. `market-watch.watchlists.v1`).
   * Deliberately separate from the title: changing it orphans what users have saved, so it
   * should only change together with a migration.
   */
  storageNamespace: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredText(source: Record<string, unknown>, key: string, where: string): string {
  const value = source[key];
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`package.json: "${where}${key}" must be a non-empty string.`);
  }
  return value.trim();
}

/** Builds the identity from a parsed `package.json`; throws naming the field that is missing. */
export function readAppIdentity(manifest: unknown): AppIdentity {
  if (!isRecord(manifest)) throw new Error('package.json: not an object.');
  const app = manifest.app;
  if (!isRecord(app)) throw new Error('package.json: "app" must be an object with title, shortTitle, storageNamespace.');
  return {
    packageName: requiredText(manifest, 'name', ''),
    version: requiredText(manifest, 'version', ''),
    description: requiredText(manifest, 'description', ''),
    title: requiredText(app, 'title', 'app.'),
    shortTitle: requiredText(app, 'shortTitle', 'app.'),
    storageNamespace: requiredText(app, 'storageNamespace', 'app.'),
  };
}

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/** Fills the `%APP_*%` placeholders of `index.html` (HTML-escaped). Unknown placeholders are left alone. */
export function fillHtmlPlaceholders(html: string, identity: AppIdentity): string {
  const values: Readonly<Record<string, string>> = {
    APP_TITLE: identity.title,
    APP_SHORT_TITLE: identity.shortTitle,
    APP_DESCRIPTION: identity.description,
    APP_VERSION: identity.version,
  };
  return html.replace(/%(APP_[A-Z_]+)%/g, (match, key: string) =>
    key in values ? escapeHtml(values[key]) : match,
  );
}
