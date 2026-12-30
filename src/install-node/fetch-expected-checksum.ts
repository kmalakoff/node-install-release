import Module from 'module';
import { NODE_DIST_BASE_URL } from '../constants.ts';
import httpStatusError from '../lib/http-status-error.ts';

// `node -e`, `node -p` and stdin scripts define require and __filename as globals, so a typeof check alone
// sends the ESM build down the CJS branch there; only the CJS build has module-scoped bindings that differ from the globals.
const _require = typeof require !== 'undefined' && require !== global.require ? require : Module.createRequire(import.meta.url);

// The sha256 nodejs.org publishes for a release file, from that release's SHASUMS256.txt.
export default function fetchExpectedChecksum(distPath: string, callback: (err?: Error | null, expected?: string) => void): void {
  const version = distPath.split('/')[0];
  const downloadPath = `${NODE_DIST_BASE_URL}/${version}/SHASUMS256.txt`;
  // deferred: get-file-compat is only needed to actually download and validate a release
  const { getContent } = _require('get-file-compat');
  getContent(downloadPath, 'utf8', (err: Error | null, res: { content?: string; statusCode?: number }) => {
    if (err) return callback(err);
    const statusErr = httpStatusError(downloadPath, res?.statusCode);
    if (statusErr) return callback(statusErr);
    const text = res?.content ?? '';
    const filename = distPath.split('/').slice(1).join('/');
    callback(undefined, (text.split(filename)[0].split('\n').pop() ?? '').trim());
  });
}
