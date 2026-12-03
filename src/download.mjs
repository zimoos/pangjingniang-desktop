import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, stat, rm, rename, readdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
export async function fileSize(path) {
  try { return (await stat(path)).size; }
  catch (error) { if (error.code === 'ENOENT') return 0; throw error; }
}

export async function verifyFile(path, artifact) {
  if (await fileSize(path) !== artifact.size) return false;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex') === artifact.sha256;
}

// curl handles range resumption and network retries. Only a verified .part becomes the installed file.
export async function downloadVerified(path, artifact, {signal, progress, beforeDownload} = {}) {
  signal?.throwIfAborted();
  await mkdir(dirname(path), {recursive:true});
  if (await verifyFile(path, artifact)) return path;
  const part = path + '.part';
  let lastFailure;
  for (const url of artifact.urls) {
    signal?.throwIfAborted();
    const length = await fileSize(part);
    if (length === artifact.size && await verifyFile(part, artifact)) {
      await rename(part, path);
      return path;
    }
    beforeDownload?.();
    if (length >= artifact.size) await rm(part, {force:true});
    const timer = progress && setInterval(() => fileSize(part).then(progress).catch(() => {}), 500);
    try {
      const args = ['--fail', '--silent', '--show-error', '--location', '--proto', '=https',
        '--proto-redir', '=https', '--retry', '2', '--connect-timeout', '12',
        '--speed-limit', '1024', '--speed-time', '35', '--continue-at', '-', '--output', part, url];
      try { await run('curl', args, {signal, windowsHide:true}); }
      catch (error) {
        if (Number(error.code) !== 33 || !length || signal?.aborted) throw error;
        // A server without Range support can still complete the download from byte zero.
        await rm(part, {force:true});
        await run('curl', args, {signal, windowsHide:true});
      }
      if (!await verifyFile(part, artifact)) {
        await rm(part, {force:true});
        throw Error('下载校验未通过');
      }
      await rename(part, path);
      progress?.(artifact.size);
      return path;
    } catch (error) {
      signal?.throwIfAborted();
      lastFailure = error;
      if (Number(error.code) === 33) await rm(part, {force:true}); // source does not accept ranges
    } finally { clearInterval(timer); }
  }
  throw Error('下载失败：' + basename(path) + '。请检查网络后继续。', {cause:lastFailure});
}

export async function extractArchive(archive, destination, {signal, strip = false} = {}) {
  await mkdir(destination, {recursive:true});
  const args = ['-xf', archive, '-C', destination];
  if (strip) args.push('--strip-components', '1');
  await run('tar', args, {signal, windowsHide:true});
}

export async function findBinary(directory, name) {
  const files = await readdir(directory, {recursive:true});
  const relative = files.find(entry => basename(entry) === name);
  return relative && join(directory, relative);
}
