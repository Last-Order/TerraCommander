import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import { buildReleaseHistory } from './scripts/build-release-history.mjs';

// Electron 45.1.0 ships these runtimes. Update the targets when upgrading Electron.
const electronNodeTarget = 'node24.22.1';
const electronChromiumTarget = 'chrome156';
const releaseHistoryVirtualId = 'virtual:release-history';
const resolvedReleaseHistoryVirtualId = `\0${releaseHistoryVirtualId}`;

function releaseHistoryPlugin() {
  return {
    name: 'terra-release-history',
    resolveId(id: string) {
      return id === releaseHistoryVirtualId ? resolvedReleaseHistoryVirtualId : undefined;
    },
    load(id: string) {
      if (id !== resolvedReleaseHistoryVirtualId) return undefined;
      const history = buildReleaseHistory(resolve('.'));
      return `export default ${JSON.stringify(history)};`;
    },
  };
}

export default defineConfig(({ command }) => {
  const development = command === 'serve';
  const macUpdateSigned =
    process.platform === 'darwin' &&
    process.env.CSC_IDENTITY_AUTO_DISCOVERY !== 'false' &&
    Boolean(process.env.CSC_LINK || process.env.CSC_NAME);
  const csp = [
    "default-src 'self'",
    `script-src 'self'${development ? " 'unsafe-inline'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${development ? ' ws://localhost:* ws://127.0.0.1:*' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');

  return {
    main: {
      resolve: { tsconfigPaths: true },
      define: {
        __MAC_UPDATE_SIGNED__: JSON.stringify(macUpdateSigned),
      },
      plugins: [releaseHistoryPlugin()],
      build: { target: electronNodeTarget },
    },
    preload: {
      resolve: { tsconfigPaths: true },
      build: {
        target: electronNodeTarget,
        externalizeDeps: false,
        isolatedEntries: true,
        rollupOptions: {
          output: { format: 'cjs', entryFileNames: '[name].cjs' },
        },
      },
    },
    renderer: {
      build: { target: electronChromiumTarget, minify: 'oxc' },
      resolve: { tsconfigPaths: true },
      plugins: [
        react(),
        {
          name: 'terra-content-security-policy',
          transformIndexHtml: {
            order: 'pre',
            handler: (html) => html.replace('__CONTENT_SECURITY_POLICY__', csp),
          },
        },
      ],
    },
  };
});
