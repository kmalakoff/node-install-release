import assert from 'assert';
import fs from 'fs';
import { safeRm } from 'fs-remove-compat';
import mkdirp from 'mkdirp-classic';
import path from 'path';
import url from 'url';
import cacheDownload from '../../src/lib/cache-download.ts';
import isNonEmptyFile from '../../src/lib/is-non-empty-file.ts';
import { defer } from '../lib/compat.ts';
import { startServer } from '../lib/server.ts';

const __dirname = path.dirname(typeof __filename !== 'undefined' ? __filename : url.fileURLToPath(import.meta.url));
const TMP_DIR = path.join(__dirname, '..', '..', '..', '.tmp', 'cache-download');

// a real local server, not nodejs.org: a fixed status and body with none of a live host's flakiness

describe('lib/cache-download', () => {
  before((cb) => safeRm(TMP_DIR, cb));
  after((cb) => safeRm(TMP_DIR, cb));

  it('a non-2xx response is not cached', (done) => {
    startServer({ '*': { status: 404, body: 'not found' } }, (startErr, server) => {
      if (startErr || !server) return done(startErr || new Error('no server'));
      const endpoint = server.url('');
      const dest = path.join(TMP_DIR, 'missing.txt');
      cacheDownload(endpoint, dest, isNonEmptyFile, (err) => {
        server.stop(() => {
          assert.ok(err);
          assert.ok(/^HTTP 404 /.test(err?.message || ''), err?.message);
          assert.equal(fs.existsSync(dest), false);
          done();
        });
      });
    });
  });

  it('a 2xx response is written to dest', (done) => {
    startServer({ '*': { body: 'the body' } }, (startErr, server) => {
      if (startErr || !server) return done(startErr || new Error('no server'));
      const endpoint = server.url('');
      const dest = path.join(TMP_DIR, 'found.txt');
      cacheDownload(endpoint, dest, isNonEmptyFile, (err) => {
        server.stop(() => {
          assert.equal(err, undefined);
          assert.equal(fs.readFileSync(dest, 'utf8'), 'the body');
          done();
        });
      });
    });
  });

  it('a non-2xx body is never at dest, not even briefly', (done) => {
    startServer({ '*': { status: 404, body: 'not found' } }, (startErr, server) => {
      if (startErr || !server) return done(startErr || new Error('no server'));
      const endpoint = server.url('');
      const dest = path.join(TMP_DIR, 'never.txt');
      let seen = false;
      let finished = false;
      // a reader polling for the cache entry while the download is in flight
      const poll = () => {
        if (finished) return;
        if (fs.existsSync(dest)) seen = true;
        defer(poll);
      };
      poll();
      cacheDownload(endpoint, dest, isNonEmptyFile, (err) => {
        finished = true;
        server.stop(() => {
          assert.ok(err);
          assert.equal(seen, false);
          done();
        });
      });
    });
  });

  it('an empty file at dest is replaced by a fresh download', (done) => {
    startServer({ '*': { body: 'the body' } }, (startErr, server) => {
      if (startErr || !server) return done(startErr || new Error('no server'));
      const endpoint = server.url('');
      const dest = path.join(TMP_DIR, 'empty.txt');
      mkdirp.sync(TMP_DIR);
      fs.writeFileSync(dest, '');
      cacheDownload(endpoint, dest, isNonEmptyFile, (err) => {
        server.stop(() => {
          assert.equal(err, undefined);
          assert.equal(fs.readFileSync(dest, 'utf8'), 'the body');
          done();
        });
      });
    });
  });

  it('a file with content at dest is a hit and is not downloaded again', (done) => {
    startServer({ '*': { body: 'from the server' } }, (startErr, server) => {
      if (startErr || !server) return done(startErr || new Error('no server'));
      const endpoint = server.url('');
      const dest = path.join(TMP_DIR, 'hit.txt');
      mkdirp.sync(TMP_DIR);
      fs.writeFileSync(dest, 'already here');
      cacheDownload(endpoint, dest, isNonEmptyFile, (err) => {
        const requests = server.requests();
        server.stop(() => {
          assert.equal(err, undefined);
          assert.equal(requests, 0);
          assert.equal(fs.readFileSync(dest, 'utf8'), 'already here');
          done();
        });
      });
    });
  });
});
