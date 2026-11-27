#!/usr/bin/env node
'use strict';
const { readFile, writeFile, mkdtemp, access, unlink, rmdir } = require('node:fs/promises');
const { join, resolve, dirname } = require('node:path');
const { homedir, tmpdir } = require('node:os');
const { parseArgs } = require('node:util');
const { stdin } = require('node:process');
const { text } = require('node:stream/consumers');

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);

async function openApp(file, markdown) {
  if (process.platform !== 'darwin') throw Error('--app 需要 macOS');
  const appName = 'MD Terminator.app';
  const candidates = [resolve(__dirname, '../dist/macos', appName),
    join(homedir(), 'Applications', appName), join('/Applications', appName)];
  let app;
  for (const candidate of candidates) {
    try {
      await access(join(candidate, 'Contents/MacOS/MDTerminator'), require('node:fs').constants.X_OK);
      app = candidate;
      break;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  if (!app) throw Error('找不到 MD Terminator.app，请先运行 npm run build:mac 或将应用安装到 ~/Applications。');
  if (file) {
    await run('/usr/bin/open', ['-a', app, resolve(file)]);
    return;
  }
  const dir = await mkdtemp(join(tmpdir(), 'md-terminator-app-'));
  const handoff = join(dir, 'article.mdterm');
  try {
    await writeFile(handoff, JSON.stringify({ text: markdown, base: process.cwd() }), {flag:'wx',mode:0o600});
    await run('/usr/bin/open', ['-a', app, handoff]);
  } catch (error) {
    await unlink(handoff).catch(() => {});
    await rmdir(dir).catch(() => {});
    throw error;
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { app: { type: 'boolean' }, output: { type: 'string', short: 'o' }, help: { type: 'boolean', short: 'h' } }
  });
  const usage = '用法: md-terminator [文章.md] [--app | -o 新页面.html]\n省略输入文件时从标准输入读取，默认输出 HTML 绝对路径，--app 在本地 Mac 应用中打开。';
  if (values.help) return console.log(usage);
  if (positionals.length > 1 || (!positionals.length && stdin.isTTY)) throw Error(usage);
  if (values.app && values.output !== undefined) throw Error('--app 与 -o 不能同时使用');
  const markdown = positionals.length ? await readFile(positionals[0], 'utf8') : await text(stdin);
  if (!markdown.trim()) throw Error('Markdown 内容为空');
  if (values.app) return openApp(positionals[0], markdown);
  const dist = resolve(__dirname, '../dist');
  let html = await readFile(join(dist, 'index.html'), 'utf8').catch(() => {
    throw Error('缺少阅读器构建，请先在工具目录运行 npm run build');
  });
  for (const match of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) {
    const asset = await readFile(join(dist, match[1]));
    const mime = match[1].endsWith('.css') ? 'text/css' : 'text/javascript';
    html = html.replace(match[0], () => match[0].replace(match[1], 'data:' + mime + ';base64,' + asset.toString('base64')));
  }
  const { bundleImages } = await import('./images.mjs');
  const images = await bundleImages(markdown, positionals.length ? dirname(resolve(positionals[0])) : process.cwd());
  const json = JSON.stringify(images).replaceAll('<', String.fromCharCode(92) + 'u003c');
  html = html.replace('<div id="root">', () => '<script type="application/json" id="agent-images">' + json + '</script><div id="root">');
  const payload = Buffer.from(markdown).toString('base64');
  html = html.replace('<div id="root">', '<script type="application/octet-stream" id="agent-markdown">' + payload + '</script><div id="root">');
  const now = new Date();
  const pad = v => String(v).padStart(2, '0');
  const stamp = String(now.getFullYear()) + pad(now.getMonth()+1) + pad(now.getDate()) + '-' +
    pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds()) + '-' +
    String(now.getMilliseconds()*1000 + Number(process.hrtime.bigint()/1000n % 1000n)).padStart(6,'0');
  const output = values.output ? resolve(values.output) :
    join(await mkdtemp(join(tmpdir(), 'md-terminator-')), 'Markdown阅读页_' + stamp + '.html');
  await writeFile(output, html, { flag: 'wx', mode: 0o600 });
  console.log(output);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
