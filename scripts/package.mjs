// Retain the original standalone packaging entry point for local build scripts.
import {spawnSync} from 'node:child_process';
const windows = process.platform === 'win32';
const result = spawnSync(windows ? 'npm.cmd' : 'npm', ['run','desktop:build','--','--bundles',windows ? 'nsis' : 'app'], {
  stdio: 'inherit',
  shell: windows,
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
