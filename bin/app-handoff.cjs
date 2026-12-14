'use strict';
const { createServer } = require('node:net');
const { mkdtemp, writeFile, rm, access } = require('node:fs/promises');
const { join } = require('node:path');

async function installedApp(home) {
  const app = join(home, 'Applications', 'MD Terminator.app');
  try {
    await access(join(app, 'Contents/MacOS/MDTerminator'), require('node:fs').constants.X_OK);
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'EACCES' && error.code !== 'ENOTDIR') throw error;
    throw Error('找不到可启动的 ~/Applications/MD Terminator.app，请在项目目录运行 npm run update:mac。');
  }
  return app;
}

// Launch Services opens only an empty marker. The article travels in memory
// over a one-shot socket inside a mode-0700 directory owned by this process.
async function sendToApp(payload, launch, timeout = 30000) {
  const directory = await mkdtemp('/tmp/md-terminator-app-');
  const marker = join(directory, 'article.mdterm');
  let client;
  let timer;
  let acknowledge, fail;
  const receipt = new Promise((resolve, reject) => { acknowledge = resolve; fail = reject; });
  const server = createServer({allowHalfOpen:true}, socket => {
    if (client) { socket.destroy(); return; }
    client = socket;
    let response = '';
    socket.on('error', fail);
    socket.on('data', data => { response += data.toString(); });
    socket.on('end', () => response === 'OK' ? acknowledge() : fail(Error('应用未接收文稿')));
    socket.end(JSON.stringify(payload));
  });
  try {
    await writeFile(marker, '', { flag: 'wx', mode: 0o600 });
    await new Promise((resolve,reject) => {
      server.once('error', reject);
      server.listen(join(directory, 'reader.sock'), resolve);
    });
    server.on('error', fail);
    timer = setTimeout(() => fail(Error('等待应用接收文稿超时')), timeout);
    await Promise.all([receipt, launch(marker)]);
  } finally {
    clearTimeout(timer);
    client?.destroy();
    server.close();
    await rm(directory, {recursive:true, force:true});
  }
}
module.exports = {installedApp, sendToApp};
