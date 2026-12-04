// Builds the browser demo and puts ONLY the built files on the Git branch "cloudways-demo",
// which Cloudways "Deployment via Git" pulls into public_html. Source code never goes there.
//   npm run cloudways:branch     then: git push origin cloudways-demo
// The demo has no server address: only "Explore the demo" works (sample data, sends nothing).
// Extra arguments are passed to git commit: npm run cloudways:branch -- --trailer "..."
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(mobile, '..');
const dist = join(mobile, 'dist-cloudways');
const branch = 'cloudways-demo';
const commitArgs = process.argv.slice(2).filter(arg => arg !== '--');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: repo, stdio: 'inherit', ...options });
  if (result.status !== 0) throw new Error(`Stopped: ${command} ${args.join(' ')} failed.`);
}
const git = (args, cwd = repo) => spawnSync('git', args, { cwd, encoding: 'utf8' });

// 1. Build the demo without any server address.
console.log('> Building the browser demo (no server address)');
const env = { ...process.env };
delete env.EXPO_PUBLIC_API_BASE_URL;
run(process.execPath, [join(mobile, 'node_modules/expo/bin/cli'), 'export', '--platform', 'web', '--output-dir', 'dist-cloudways', '--clear'], { cwd: mobile, env });
copyFileSync(join(mobile, 'deploy/cloudways.htaccess'), join(dist, '.htaccess'));
copyFileSync(join(mobile, 'deploy/cloudways-index.php'), join(dist, 'index.php'));
const bundles = join(dist, '_expo/static/js/web');
for (const name of readdirSync(bundles)) {
  if (/https?:\/\/(127\.0\.0\.1|localhost|192\.168\.|10\.)[^"']*:30\d\d|centralfleet\.ca\/api/.test(readFileSync(join(bundles, name), 'utf8'))) {
    throw new Error('Stopped: the build contains a server address. Unset EXPO_PUBLIC_API_BASE_URL and run again.');
  }
}
const expected = ['.htaccess', '_expo', 'assets', 'favicon.ico', 'index.html', 'index.php', 'metadata.json'];
const built = readdirSync(dist).sort();
if (JSON.stringify(built) !== JSON.stringify([...expected].sort())) throw new Error('Stopped: unexpected files in dist-cloudways: ' + built.join(', '));

// 2. Replace the branch contents with the build, in a temporary worktree (your working folder is not touched).
const worktree = mkdtempSync(join(tmpdir(), 'cf-cloudways-'));
rmSync(worktree, { recursive: true, force: true });
const source = git(['rev-parse', '--short', 'HEAD']).stdout.trim();
if (git(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]).status === 0) run('git', ['worktree', 'add', worktree, branch]);
else {
  run('git', ['worktree', 'add', '--detach', worktree]);
  run('git', ['checkout', '--orphan', branch], { cwd: worktree });
}
try {
  for (const entry of readdirSync(worktree)) if (entry !== '.git') rmSync(join(worktree, entry), { recursive: true, force: true });
  cpSync(dist, worktree, { recursive: true });
  run('git', ['add', '-A'], { cwd: worktree });
  if (!git(['status', '--porcelain'], worktree).stdout.trim()) console.log('\nNo changes: the branch already has this build.');
  else {
    run('git', ['commit', '-q', '-m', `Cloudways demo build from ${source}`, ...commitArgs], { cwd: worktree });
    console.log(`\nBranch ${branch} updated (${git(['rev-parse', '--short', 'HEAD'], worktree).stdout.trim()}): only ${expected.join(', ')}.`);
  }
} finally {
  run('git', ['worktree', 'remove', '--force', worktree]);
  if (existsSync(worktree)) rmSync(worktree, { recursive: true, force: true });
}
console.log(`Next: git push origin ${branch}   then on Cloudways: Deployment via Git -> Pull.`);
