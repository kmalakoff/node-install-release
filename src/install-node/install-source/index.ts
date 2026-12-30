import { safeRm } from 'fs-remove-compat';
import path from 'path';
import Queue from 'queue-cb';
import tempSuffix from 'temp-suffix';

import { NODE_DIST_BASE_URL } from '../../constants.ts';
import extract from '../../lib/extract.ts';
import type { NoParamCallback, ResolvedInstallOptions } from '../../types.ts';
import downloadValidated from '../download-validated.ts';
import buildPosix from './build-posix.ts';
import buildWin32 from './build-win32.ts';

export default function InstallSource(distPath: string, dest: string, options: ResolvedInstallOptions, callback: NoParamCallback): void {
  const platform = options.platform;
  const build = platform === 'win32' ? buildWin32 : buildPosix;
  const downloadPath = `${NODE_DIST_BASE_URL}/${distPath}`;
  // Use temp build path to avoid race conditions with parallel builds
  const tempBuildPath = tempSuffix(path.join(options.buildPath, path.basename(distPath)));
  const cachePath = path.join(options.cachePath, path.basename(downloadPath));

  const queue = new Queue(1);
  queue.defer((cb) => downloadValidated(distPath, downloadPath, cachePath, options, (err) => cb(err)));
  queue.defer((cb) => extract(cachePath, tempBuildPath, (err) => cb(err)));
  queue.defer((cb) => build(tempBuildPath, dest, options, (err) => cb(err)));
  queue.await((err) => {
    // Always clean up temp build directory
    safeRm(tempBuildPath, () => callback(err));
  });
}
