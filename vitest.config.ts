import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { buildReleaseHistory } from './scripts/build-release-history.mjs';

const releaseHistoryVirtualId = 'virtual:release-history';
const resolvedReleaseHistoryVirtualId = `\0${releaseHistoryVirtualId}`;

export default defineConfig({
  resolve: { tsconfigPaths: true },
  define: {
    __MAC_UPDATE_SIGNED__: JSON.stringify(false),
  },
  plugins: [
    {
      name: 'terra-release-history-test',
      resolveId(id) {
        return id === releaseHistoryVirtualId ? resolvedReleaseHistoryVirtualId : undefined;
      },
      load(id) {
        if (id !== resolvedReleaseHistoryVirtualId) return undefined;
        const history = buildReleaseHistory(resolve('.'));
        return `export default ${JSON.stringify(history)};`;
      },
    },
  ],
  test: {
    clearMocks: true,
    restoreMocks: true,
    environment: 'node',
    projects: [
      {
        extends: true,
        test: { name: 'backend', include: ['src/{main,shared}/**/*.test.ts'] },
      },
      {
        extends: true,
        test: { name: 'renderer', include: ['src/renderer/**/*.test.ts'] },
      },
    ],
  },
});
