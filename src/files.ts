import Module from 'module';
import moduleRoot from 'module-root-sync';
import path from 'path';
import url from 'url';
import type { File } from './types.ts';

// `node -e`, `node -p` and stdin scripts define require and __filename as globals, so a typeof check alone
// sends the ESM build down the CJS branch there; only the CJS build has module-scoped bindings that differ from the globals.
const _require = typeof require !== 'undefined' && require !== global.require ? require : Module.createRequire(import.meta.url);
const __dirname = path.dirname(typeof __filename !== 'undefined' && __filename !== global.__filename ? __filename : url.fileURLToPath(import.meta.url));

// dist/{esm,cjs}/files.js and src/files.ts (under the TypeScript loader) sit at different depths from the package root
const files = _require(path.join(moduleRoot(__dirname), 'assets', 'files.cjs')) as Record<string, File[]>;

export default files;
