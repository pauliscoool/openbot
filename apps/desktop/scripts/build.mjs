import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  copyFileSync,
  rmSync,
  readFileSync,
  writeFileSync,
  symlinkSync,
  chmodSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve, sep, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import * as esbuild from 'esbuild';

const require = createRequire(import.meta.url);
const desktopRoot = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(desktopRoot, '..');
const repoRoot = resolve(appRoot, '../..');
const dist = join(appRoot, 'dist');
const args = new Set(process.argv.slice(2));
const isDev = args.has('--dev');
const isWin = args.has('--win');
const isMac = args.has('--mac');
const isLinux = args.has('--linux');

function run(command, commandArgs, cwd = repoRoot) {
  const quoted = commandArgs.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg));
  const result = spawnSync(command, quoted, {
    cwd,
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      CSC_IDENTITY_AUTO_DISCOVERY: 'false',
      CI: 'false',
    },
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${quoted.join(' ')} failed`);
  }
}

function findFile(root, name) {
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        stack.push(full);
      } else if (entry.name.toLowerCase() === name.toLowerCase()) {
        return full;
      }
    }
  }
  return '';
}

/** @returns {'win32' | 'darwin' | 'linux'} */
function packagingPlatform() {
  if (isWin) return 'win32';
  if (isMac) return 'darwin';
  if (isLinux) return 'linux';
  return process.platform;
}

/**
 * Embedded Postgres npm package for a platform/arch.
 * @param {'win32' | 'darwin' | 'linux'} platform
 * @param {'x64' | 'arm64'} arch
 */
function embeddedPostgresPackage(platform, arch) {
  if (platform === 'win32') return '@embedded-postgres/windows-x64';
  if (platform === 'darwin') {
    return arch === 'arm64' ? '@embedded-postgres/darwin-arm64' : '@embedded-postgres/darwin-x64';
  }
  if (platform === 'linux') {
    return arch === 'arm64' ? '@embedded-postgres/linux-arm64' : '@embedded-postgres/linux-x64';
  }
  throw new Error(`Unsupported desktop platform: ${platform}`);
}

function resolvePackageDir(pkgName) {
  try {
    return dirname(require.resolve(`${pkgName}/package.json`));
  } catch {
    return join(repoRoot, 'node_modules', ...pkgName.split('/'));
  }
}

/**
 * npm publishes platform packages without real symlinks; hydrate from pg-symlinks.json
 * after copying `native/` → dist/pgsql (manifest paths use a `native/` prefix).
 */
function hydratePgSymlinks(dest) {
  const manifest = join(dest, 'pg-symlinks.json');
  if (!existsSync(manifest)) return;
  /** @type {{ source: string; target: string }[]} */
  let entries = [];
  try {
    entries = JSON.parse(readFileSync(manifest, 'utf8'));
  } catch {
    return;
  }
  const stripNative = (p) => p.replace(/\\/g, '/').replace(/^native\//, '');
  let created = 0;
  for (const { source, target } of entries) {
    const absSource = join(dest, stripNative(source));
    const absTarget = join(dest, stripNative(target));
    if (!existsSync(absSource)) continue;
    const dir = dirname(absTarget);
    const linkTarget = relative(dir, absSource) || absSource;
    try {
      symlinkSync(linkTarget, absTarget);
      created += 1;
    } catch {
      /* already exists or unsupported on this FS */
    }
  }
  if (created) console.log(`Hydrated ${created} Postgres library symlink(s).`);
}

/** Mark copied Postgres binaries executable (required for Linux/macOS packages). */
function chmodPgBinaries(dest) {
  const bin = join(dest, 'bin');
  if (!existsSync(bin)) return;
  let entries = [];
  try {
    entries = readdirSync(bin);
  } catch {
    return;
  }
  for (const name of entries) {
    try {
      chmodSync(join(bin, name), 0o755);
    } catch {
      /* Windows host may ignore mode bits */
    }
  }
}

/**
 * @param {'win32' | 'darwin' | 'linux'} platform
 * @param {'x64' | 'arm64'} arch
 */
function copyPgsql(platform, arch) {
  const dest = join(dist, 'pgsql');
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  const pkgName = embeddedPostgresPackage(platform, arch);
  const pkgDir = resolvePackageDir(pkgName);
  const native = join(pkgDir, 'native');
  const source = existsSync(native) ? native : pkgDir;
  if (!existsSync(source)) {
    throw new Error(`Install ${pkgName} before building the desktop package.`);
  }
  cpSync(source, dest, { recursive: true });
  hydratePgSymlinks(dest);
  if (platform !== 'win32') chmodPgBinaries(dest);
  const ctlName = platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl';
  const ctl = findFile(dest, ctlName);
  if (!ctl) {
    throw new Error(`Postgres binaries were copied from ${pkgName} but ${ctlName} was not found.`);
  }
  console.log(`PostgreSQL binaries (${pkgName}):`, dirname(ctl));
}

function copyWebProduction() {
  const dest = join(dist, 'web');
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  const webApp = join(repoRoot, 'apps/web');
  const webPkg = JSON.parse(readFileSync(join(webApp, 'package.json'), 'utf8'));
  writeFileSync(
    join(dest, 'package.json'),
    JSON.stringify(
      {
        name: 'openbot-ui',
        private: true,
        dependencies: {
          next: webPkg.dependencies.next,
          react: webPkg.dependencies.react,
          'react-dom': webPkg.dependencies['react-dom'],
        },
      },
      null,
      2,
    ),
  );
  copyFileSync(join(webApp, 'next.config.mjs'), join(dest, 'next.config.mjs'));
  const nextSrc = join(webApp, '.next');
  if (!existsSync(nextSrc)) {
    throw new Error('Next.js build output missing (.next).');
  }
  cpSync(nextSrc, join(dest, '.next'), {
    recursive: true,
    filter: (src) => !src.includes(`${sep}cache`) && !src.endsWith('trace'),
  });
  const publicSrc = join(webApp, 'public');
  if (existsSync(publicSrc)) {
    cpSync(publicSrc, join(dest, 'public'), { recursive: true });
  }
  console.log('Installing UI runtime (next/react only)…');
  run('npm', ['install', '--omit=dev', '--no-fund', '--no-audit'], dest);
}

async function bundle() {
  mkdirSync(dist, { recursive: true });
  await esbuild.build({
    entryPoints: [join(appRoot, 'src/main.ts')],
    outfile: join(dist, 'main.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron'],
    sourcemap: true,
  });
  await esbuild.build({
    entryPoints: [join(appRoot, 'src/preload.ts')],
    outfile: join(dist, 'preload.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron'],
  });
  await esbuild.build({
    entryPoints: [join(appRoot, 'src/runtime.ts')],
    outfile: join(dist, 'runtime.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    sourcemap: true,
    packages: 'bundle',
    banner: {
      js: "var openbotImportMetaUrl = require('url').pathToFileURL(__filename).href;",
    },
    define: {
      'import.meta.url': 'openbotImportMetaUrl',
    },
    external: ['electron', 'pg-native'],
    logOverride: { 'empty-import-meta': 'silent' },
    plugins: [
      {
        name: 'stub-native-addons',
        setup(build) {
          build.onResolve({ filter: /\.node$/ }, (args) => ({
            path: args.path,
            namespace: 'native-stub',
          }));
          build.onResolve({ filter: /^cpu-features$/ }, (args) => ({
            path: args.path,
            namespace: 'native-stub',
          }));
          build.onLoad({ filter: /.*/, namespace: 'native-stub' }, () => ({
            contents: 'module.exports = {};',
            loader: 'js',
          }));
        },
      },
    ],
  });
  copyFileSync(join(appRoot, 'src/splash.html'), join(dist, 'splash.html'));
  copyFileSync(join(repoRoot, 'packages/database/drizzle/0000_init.sql'), join(dist, 'schema.sql'));
}

/** @returns {Array<'x64' | 'arm64'>} */
function macArches() {
  const arches = [];
  if (args.has('--arm64')) arches.push('arm64');
  if (args.has('--x64')) arches.push('x64');
  if (arches.length) return arches;
  // Both by default (separate electron-builder runs; Postgres binaries are arch-specific).
  return ['arm64', 'x64'];
}

async function main() {
  console.log('Bundling OpenBot desktop runtime…');
  await bundle();

  if (!isDev && !args.has('--pack-only')) {
    console.log('Building UI…');
    run('pnpm', ['--filter', '@openbot/web', 'build']);
    copyWebProduction();
  }

  if (isMac || (!isDev && !isWin && !isLinux && args.has('--installer') && process.platform === 'darwin')) {
    for (const arch of macArches()) {
      console.log(`Copying embedded PostgreSQL (darwin-${arch})…`);
      copyPgsql('darwin', arch);
      console.log(`Building macOS ${arch} (dmg + zip, unsigned)…`);
      run(
        'pnpm',
        [
          'exec',
          'electron-builder',
          '--mac',
          'dmg',
          'zip',
          `--${arch}`,
          '--config',
          'electron-builder.yml',
          '--publish',
          'never',
        ],
        appRoot,
      );
    }
  } else if (isWin || (!isDev && args.has('--installer') && process.platform === 'win32')) {
    console.log('Copying embedded PostgreSQL (windows-x64)…');
    copyPgsql('win32', 'x64');
    console.log('Building Windows NSIS installer…');
    run(
      'pnpm',
      ['exec', 'electron-builder', '--win', 'nsis', '--config', 'electron-builder.yml', '--publish', 'never'],
      appRoot,
    );
  } else if (isLinux || (!isDev && args.has('--installer') && process.platform === 'linux')) {
    console.log('Copying embedded PostgreSQL (linux-x64)…');
    copyPgsql('linux', 'x64');
    if (process.platform !== 'linux') {
      console.log(
        `Skipping electron-builder Linux pack on ${process.platform}. Config and linux-x64 Postgres are ready; run pnpm dist:linux on a Linux host or CI.`,
      );
    } else {
      console.log('Building Linux AppImage/deb…');
      run(
        'pnpm',
        [
          'exec',
          'electron-builder',
          '--linux',
          'AppImage',
          'deb',
          '--config',
          'electron-builder.yml',
          '--publish',
          'never',
        ],
        appRoot,
      );
    }
  } else {
    // Dev / pack-only: host platform Postgres for local electron .
    const platform = packagingPlatform();
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
    console.log(`Copying embedded PostgreSQL (${platform}/${arch})…`);
    copyPgsql(platform, arch);
  }

  console.log('Desktop build complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
