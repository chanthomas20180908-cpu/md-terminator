import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cli = fileURLToPath(new URL('../bin/md-terminator.cjs', import.meta.url));

test('app and HTML output modes are mutually exclusive', () => {
  const result = spawnSync(process.execPath, [cli, '--app', '-o', 'report.html'], {
    input: '# Title', encoding: 'utf8'
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--app 与 -o/);
  assert.equal(result.stdout, '');
});

test('empty agent output does not open an application', () => {
  const result = spawnSync(process.execPath, [cli, '--app'], { input: ' \n', encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Markdown 内容为空/);
});

test('handoff sends article over a private socket and leaves only an empty launch marker', async () => {
  const {sendToApp} = await import('../bin/app-handoff.cjs');
  const {connect} = await import('node:net');
  const {readFile,stat} = await import('node:fs/promises');
  const {dirname, join} = await import('node:path');
  const payload = {text:'# 只在内存',base:'/tmp',filename:''};
  let marker;
  await sendToApp(payload, async path => {
    marker = path;
    assert.equal((await stat(dirname(path))).mode & 0o777, 0o700);
    assert.equal((await readFile(path)).length, 0);
    await new Promise((resolve,reject) => {
      const socket = connect({path:join(dirname(path),'reader.sock'),allowHalfOpen:true});
      const chunks = [];
      socket.on('error',reject);
      socket.on('data',chunk => chunks.push(chunk));
      socket.on('end',() => {
        try { assert.deepEqual(JSON.parse(Buffer.concat(chunks)),payload); socket.end('OK'); resolve(); }
        catch (e) { socket.destroy(); reject(e); }
      });
    });
  });
  await assert.rejects(stat(marker), {code:'ENOENT'});
});

test('app mode requires the executable in the user Applications installation', async t => {
  const {installedApp} = await import('../bin/app-handoff.cjs');
  const {mkdtemp, mkdir, writeFile, rm} = await import('node:fs/promises');
  const {join, dirname} = await import('node:path');
  const {tmpdir} = await import('node:os');
  const directory = await mkdtemp(join(tmpdir(), 'md-terminator-install-test-'));
  t.after(() => rm(directory, {recursive:true, force:true}));
  await assert.rejects(installedApp(directory), /npm run update:mac/);
  const app = join(directory, 'Applications', 'MD Terminator.app');
  const executable = join(app, 'Contents', 'MacOS', 'MDTerminator');
  await mkdir(dirname(executable), {recursive:true});
  await writeFile(executable, '', {mode:0o700});
  assert.equal(await installedApp(directory), app);
});
