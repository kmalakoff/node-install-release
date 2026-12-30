import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import { safeRm } from 'fs-remove-compat';
import mkdirp from 'mkdirp-classic';
import path from 'path';
import url from 'url';
import { NODE_DIST_BASE_URL } from '../../../src/constants.ts';
import downloadValidated from '../../../src/install-node/download-validated.ts';
import type { ResolvedInstallOptions } from '../../../src/types.ts';
import { startServer } from '../../lib/server.ts';

// reaches nodejs.org: a real release artifact and its published SHASUMS256.txt
const __dirname = path.dirname(typeof __filename !== 'undefined' ? __filename : url.fileURLToPath(import.meta.url));
const TMP_DIR = path.join(__dirname, '..', '..', '..', '.tmp', 'download-validated');
const DIST_PATH = 'v0.8.28/node.exe';
const DOWNLOAD_PATH = `${NODE_DIST_BASE_URL}/${DIST_PATH}`;
const CACHE_PATH = path.join(TMP_DIR, 'node-v0.8.28.exe');
const OPTIONS = { cachePath: TMP_DIR } as unknown as ResolvedInstallOptions;

function sha256(file: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

describe('installNode/downloadValidated', () => {
  beforeEach((cb) => safeRm(TMP_DIR, (err) => (err ? cb(err) : mkdirp(TMP_DIR, (err) => cb(err)))));
  after((cb) => safeRm(TMP_DIR, cb));

  it('replaces a corrupt cached file with a valid download', (done) => {
    fs.writeFileSync(CACHE_PATH, 'truncated');
    downloadValidated(DIST_PATH, DOWNLOAD_PATH, CACHE_PATH, OPTIONS, (err, checksum) => {
      if (err) return done(err);
      assert.ok(checksum?.match);
      assert.equal(sha256(CACHE_PATH), checksum?.expected);
      done();
    });
  });

  it('does not download a valid cached file again', (done) => {
    downloadValidated(DIST_PATH, DOWNLOAD_PATH, CACHE_PATH, OPTIONS, (err) => {
      if (err) return done(err);
      // a mtime in the past: a second download would write the file again and move it
      const past = new Date(946684800000);
      fs.utimesSync(CACHE_PATH, past, past);
      downloadValidated(DIST_PATH, DOWNLOAD_PATH, CACHE_PATH, OPTIONS, (err, checksum) => {
        if (err) return done(err);
        assert.ok(checksum?.match);
        assert.equal(fs.statSync(CACHE_PATH).mtime.getTime(), past.getTime());
        done();
      });
    });
  });

  it('removes a file that fails validation after the retry', (done) => {
    // a checksum entry for another file name: the download can never match it
    downloadValidated('v0.8.28/node-no-such.exe', DOWNLOAD_PATH, CACHE_PATH, OPTIONS, (err, checksum) => {
      assert.ok(err);
      assert.equal(checksum?.match, false);
      assert.equal(fs.existsSync(CACHE_PATH), false);
      done();
    });
  });

  it('fetches a download that fails its checksum once more', (done) => {
    // a real server: the first body is wrong, the second is the real file
    downloadValidated(DIST_PATH, DOWNLOAD_PATH, CACHE_PATH, OPTIONS, (err) => {
      if (err) return done(err);
      const good = fs.readFileSync(CACHE_PATH);
      fs.unlinkSync(CACHE_PATH);
      const routes = { '/node.exe': [{ body: 'not the release' }, { bodyBase64: good.toString('base64') }] };
      startServer(routes, (startErr, server) => {
        if (startErr || !server) return done(startErr || new Error('no server'));
        downloadValidated(DIST_PATH, server.url('/node.exe'), CACHE_PATH, OPTIONS, (err, checksum) => {
          const requests = server.requests();
          server.stop(() => {
            if (err) return done(err);
            assert.equal(requests, 2);
            assert.ok(checksum?.match);
            assert.equal(sha256(CACHE_PATH), checksum?.expected);
            done();
          });
        });
      });
    });
  });
});
