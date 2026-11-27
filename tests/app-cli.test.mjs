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
