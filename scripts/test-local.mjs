import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontend = path.join(root, 'frontend');
const npmCli = process.env.npm_execpath;

if (!npmCli) {
  console.error('Run this workflow with "npm run test:local".');
  process.exit(1);
}

console.log('Running backend tests, frontend tests, and frontend production build.');
console.log('Dependencies are not installed automatically by this command.');

function run(args) {
  console.log(`\n> npm ${args.join(' ')}`);
  const result = spawnSync(process.execPath, [npmCli, ...args], {
    cwd: root,
    stdio: 'inherit',
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status || 1);
}

run(['--prefix', root, 'test']);
run(['--prefix', frontend, 'test']);
run(['--prefix', frontend, 'run', 'build']);
