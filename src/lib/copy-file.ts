import { safeRm } from 'fs-remove-compat';
import Module from 'module';
import Queue from 'queue-cb';
import type { NoParamCallback } from '../types.ts';

import ensureDestinationParent from './ensure-destination-parent.ts';

// `node -e`, `node -p` and stdin scripts define require and __filename as globals, so a typeof check alone
// sends the ESM build down the CJS branch there; only the CJS build has module-scoped bindings that differ from the globals.
const _require = typeof require !== 'undefined' && require !== global.require ? require : Module.createRequire(import.meta.url);

export default function safeCopyFile(src: string, dest: string, callback: NoParamCallback) {
  const queue = new Queue(1);

  queue.defer(ensureDestinationParent.bind(null, dest));
  queue.defer((cb) => safeRm(dest, (err) => cb(err)));
  queue.defer((cb) => {
    // deferred: fs-copy-compat is only needed when a file is actually copied
    const { copyFile } = _require('fs-copy-compat');
    copyFile(src, dest, (err: Error | null) => cb(err));
  });
  queue.await(callback);
}
