import type { AppIdentity } from './appManifest.ts';

/**
 * The app's name and namespaces, for use anywhere in `src/`. Injected at build time by
 * `vite.config.ts` from `package.json` — edit the name there, not here. See `appManifest.ts`.
 */
export const APP_IDENTITY: AppIdentity = __APP_IDENTITY__;

export type { AppIdentity };
