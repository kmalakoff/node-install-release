import Module from 'module';
import path from 'path';
import Queue from 'queue-cb';
import { NPM_DIST_TAGS_URL, NPM_DIST_URL, NPM_MIN_VERSION } from '../constants.ts';
import cacheDownload from '../lib/cache-download.ts';
import extract from '../lib/extract.ts';
import httpStatusError from '../lib/http-status-error.ts';
import isNonEmptyFile from '../lib/is-non-empty-file.ts';

import type { ResolvedInstallOptions } from '../types.ts';

// `node -e`, `node -p` and stdin scripts define require and __filename as globals, so a typeof check alone
// sends the ESM build down the CJS branch there; only the CJS build has module-scoped bindings that differ from the globals.
const _require = typeof require !== 'undefined' && require !== global.require ? require : Module.createRequire(import.meta.url);

export type Callback = (error?: Error | null, npmVersion?: string) => void;

export default function installLib(version: string, dest: string, options: ResolvedInstallOptions, callback: Callback): void {
  const platform = options.platform;
  const libPath = platform === 'win32' ? dest : path.join(dest, 'lib');
  const installPath = path.join(libPath, 'node_modules', 'npm');

  // deferred: both pull fetch-json-cache / get-file-compat, only needed to actually install npm
  const { getDistAsync } = _require('node-filename-to-dist-paths');
  const { getContent } = _require('get-file-compat');
  getDistAsync(version, (_err: Error | null, dist: { npm?: string }) => {
    // pin the npm major only when the dist index knows this version; unknown means use latest
    const npmMajor = dist && dist.npm ? Math.max(+dist.npm.split('.')[0], NPM_MIN_VERSION) : null;

    getContent(NPM_DIST_TAGS_URL, 'utf8', (err: Error | null, res: { content?: string; statusCode?: number }) => {
      if (err) return callback(err);
      const statusErr = httpStatusError(NPM_DIST_TAGS_URL, res?.statusCode);
      if (statusErr) return callback(statusErr);
      try {
        const distTags = JSON.parse(res?.content ?? '{}') as Record<string, string>;
        const npmVersion = npmMajor === null ? distTags.latest : distTags[`latest-${npmMajor}`] || distTags[`next-${npmMajor}`] || distTags.latest;
        const downloadPath = `${NPM_DIST_URL}/-/npm-${npmVersion}.tgz`;
        const cachePath = path.join(options.cachePath, path.basename(downloadPath));

        // npm publishes no sha256 for its tarballs, so a cached one is only checked to be a file with content
        const queue = new Queue(1);
        queue.defer((cb) => cacheDownload(downloadPath, cachePath, isNonEmptyFile, (err) => cb(err)));
        queue.defer((cb) => extract(cachePath, installPath, (err) => cb(err)));
        queue.await((err) => {
          err ? callback(err) : callback(undefined, npmVersion);
        });
      } catch (_e) {
        return callback(new Error('Failed to parse npm dist-tags'));
      }
    });
  });
}
