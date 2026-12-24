import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const webDir = path.join(rootDir, 'apps', 'web');
const isWin = process.platform === 'win32';
const npxCmd = isWin ? 'npx.cmd' : 'npx';
const gitCmd = isWin ? 'git.exe' : 'git';

function run(cmd, args, cwd = webDir, opts = {}) {
  return spawnSync(cmd, args, {
    cwd,
    shell: isWin,
    stdio: opts.capture ? 'pipe' : 'inherit',
    encoding: 'utf8',
  });
}

function getExistingDbId(dbName) {
  const res = run(npxCmd, ['wrangler', 'd1', 'list', '--json'], webDir, { capture: true });
  if (res.status !== 0 || !res.stdout) return null;
  try {
    const start = res.stdout.indexOf('[');
    if (start === -1) return null;
    const list = JSON.parse(res.stdout.slice(start));
    const found = list.find((db) => db && db.name === dbName);
    return found?.uuid || null;
  } catch {
    return null;
  }
}

function updateWranglerToml(filePath, dbId) {
  let content = fs.readFileSync(filePath, 'utf8');
  content = content.replace(/^name\s*=\s*"[^"]*"/m, 'name = "gurukrupa-software"');
  content = content.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${dbId}"`);
  fs.writeFileSync(filePath, content, 'utf8');
  console.log(`Updated ${path.relative(rootDir, filePath)}`);
}

console.log('\n============================================================');
console.log('  Gurukrupa Auto Parts — 24/7 Cloudflare Live Setup');
console.log('============================================================\n');

// 1. Ensure user is logged into Cloudflare
console.log('[1/6] Checking Cloudflare login...');
const who = run(npxCmd, ['wrangler', 'whoami'], webDir, { capture: true });
if (who.status !== 0) {
  console.log('Opening browser to sign in to your Cloudflare account...');
  const login = run(npxCmd, ['wrangler', 'login'], webDir);
  if (login.status !== 0) {
    console.error('\nCloudflare login failed or was cancelled.');
    process.exit(1);
  }
} else {
  console.log('Already signed in to Cloudflare.');
}

// 2. Find or create D1 database "gurukrupa-db"
console.log('\n[2/6] Setting up D1 database "gurukrupa-db"...');
let dbId = getExistingDbId('gurukrupa-db');
if (!dbId) {
  const createRes = run(npxCmd, ['wrangler', 'd1', 'create', 'gurukrupa-db'], webDir);
  if (createRes.status !== 0) {
    console.error('\nCould not create D1 database "gurukrupa-db".');
    process.exit(1);
  }
  dbId = getExistingDbId('gurukrupa-db');
}
if (!dbId) {
  console.error('\nCould not read the D1 database_id. Check Cloudflare Dashboard -> D1.');
  process.exit(1);
}
console.log(`D1 Database ready! database_id = ${dbId}`);

// 3. Create R2 bucket "gurukrupa-files" (safe if already exists)
console.log('\n[3/6] Setting up R2 bucket "gurukrupa-files"...');
const r2Res = run(npxCmd, ['wrangler', 'r2', 'bucket', 'create', 'gurukrupa-files'], webDir, { capture: true });
if (r2Res.status === 0) {
  console.log('R2 bucket "gurukrupa-files" created!');
} else {
  const out = `${r2Res.stdout || ''} ${r2Res.stderr || ''}`;
  if (/already exists|10004/i.test(out)) {
    console.log('R2 bucket "gurukrupa-files" already exists.');
  } else {
    console.warn('Warning creating R2 bucket (create it manually in Dashboard if R2 is not enabled yet):');
    console.warn(out.trim());
  }
}

// 4. Update both wrangler.toml files
console.log('\n[4/6] Updating wrangler.toml files with real database_id & Worker name...');
updateWranglerToml(path.join(rootDir, 'wrangler.toml'), dbId);
updateWranglerToml(path.join(webDir, 'wrangler.toml'), dbId);

// 5. Initialize remote D1 tables & default settings
console.log('\n[5/6] Creating tables & default settings on live Cloudflare D1...');
const migrate = run(
  npxCmd,
  ['wrangler', 'd1', 'execute', 'gurukrupa-db', '--remote', '--yes', '--file=./migrations/0001_init.sql'],
  webDir
);
if (migrate.status !== 0) {
  console.error('\nRemote D1 migration failed.');
  process.exit(1);
}
const seed = run(
  npxCmd,
  ['wrangler', 'd1', 'execute', 'gurukrupa-db', '--remote', '--yes', '--file=./seed.sql'],
  webDir
);
if (seed.status !== 0) {
  console.warn('\nWarning: seed.sql returned non-zero (settings may already exist).');
}

// 6. Push updated wrangler.toml files to GitHub & deploy live
console.log('\n[6/6] Pushing config to GitHub & deploying live to Cloudflare...');
run(gitCmd, ['add', 'wrangler.toml', 'apps/web/wrangler.toml'], rootDir);
run(gitCmd, ['commit', '-m', 'Configure real Cloudflare D1 database_id and Worker name'], rootDir);
run(gitCmd, ['push', 'origin', 'main'], rootDir);

console.log('\nDeploying live from apps/web...');
const build = run(isWin ? 'npm.cmd' : 'npm', ['run', 'build'], webDir);
if (build.status === 0) {
  const deploy = run(npxCmd, ['wrangler', 'deploy'], webDir);
  if (deploy.status === 0) {
    console.log('\n============================================================');
    console.log('  SUCCESS! Your app is now LIVE 24/7 on Cloudflare!');
    console.log('  Open the *.workers.dev link shown above on your phone!');
    console.log('  Login: gurukrupaautoparts2024@gmail.com / gurukrupa2024');
    console.log('============================================================\n');
    process.exit(0);
  }
}

console.log('\nConfig pushed to GitHub! Cloudflare CI will deploy automatically.');
