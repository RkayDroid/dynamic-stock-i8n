/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import manifest from './package.json' with { type: 'json' }
import { fillHtmlPlaceholders, readAppIdentity } from './src/config/appManifest.ts'

/** The app's name etc., from package.json — the single place it is defined. */
const identity = readAppIdentity(manifest)

/** Fills `%APP_TITLE%`-style placeholders in index.html from package.json. */
function appIdentityHtml(): Plugin {
  return {
    name: 'app-identity-html',
    transformIndexHtml: (html) => fillHtmlPlaceholders(html, identity),
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), appIdentityHtml()],
  define: {
    __APP_IDENTITY__: JSON.stringify(identity),
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // App-level tests drive several lookups/fetches through user-event; allow headroom on slow CI.
    testTimeout: 15_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/main.tsx', 'src/test/**', 'src/**/*.test.{ts,tsx}', 'src/**/*.d.ts'],
    },
  },
})
