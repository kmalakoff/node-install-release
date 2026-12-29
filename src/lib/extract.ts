import mkdirp from 'mkdirp-classic';
import Module from 'module';
import path from 'path';
import Queue from 'queue-cb';

import type { NoParamCallback } from '../types.ts';

// `node -e`, `node -p` and stdin scripts define require and __filename as globals, so a typeof check alone
// sends the ESM build down the CJS branch there; only the CJS build has module-scoped bindings that differ from the globals.
const _require = typeof require !== 'undefined' && require !== global.require ? require : Module.createRequire(import.meta.url);

interface ExtractOptions {
  strip?: number;
  time?: number;
}

export default function extract(src: string, dest: string, options: ExtractOptions | NoParamCallback, callback?: NoParamCallback): void {
  const done = (typeof options === 'function' ? options : callback) as NoParamCallback;
  const extractOptions = { strip: 1, time: 1000, ...(typeof options === 'function' ? {} : options) };
  // deferred: fast-extract pulls tar/zip/7z/xz/bzip2 decompressors, only needed when an archive is actually extracted
  const fastExtractModule = _require('fast-extract');
  const fastExtract = fastExtractModule.default || fastExtractModule;
  const queue = new Queue(1);
  queue.defer((cb) => mkdirp(path.dirname(dest), (err) => cb(err)));
  queue.defer(fastExtract.bind(null, src, dest, extractOptions));
  queue.await(done);
}
