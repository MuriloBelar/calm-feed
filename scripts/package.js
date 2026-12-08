const { execFileSync } = require('node:child_process');
const { rename, rm } = require('node:fs/promises');
const { resolve } = require('node:path');

const root = resolve(__dirname, '..');
const output = resolve(root, 'calm-feed.zip');
const temporary = resolve(root, `.calm-feed-${process.pid}.zip`);

async function main() {
  try {
    execFileSync('zip', ['-r', '-X', temporary, 'extension'], { cwd: root, stdio: 'inherit' });
    await rename(temporary, output);
    console.log('Created calm-feed.zip');
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

main().catch((error) => {
  console.error(error.message || String(error));
  process.exitCode = 1;
});