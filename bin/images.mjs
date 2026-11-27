import { localImageUrls } from '../src/image-urls.mjs';
import { normalizeUri } from 'micromark-util-sanitize-uri';
import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function bundleImages(markdown, base) {
  const refs = Object.create(null), files = [], seen = new Map();
  for (const url of localImageUrls(markdown)) {
    const key = normalizeUri(url);
    try {
      const path = await realpath(resolve(base, decodeURIComponent(url)));
      if (!seen.has(path)) {
        if (!(await stat(path)).isFile()) throw Error('不是普通文件');
        const b = await readFile(path);
        let mime;
        if (b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) mime = 'png';
        else if (b.readUIntBE(0,3) === 0xffd8ff) mime = 'jpeg';
        else if (/^GIF8[79]a/.test(b.toString('ascii',0,6))) mime = 'gif';
        else if (b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WEBP') mime = 'webp';
        else throw Error('不支持的图片格式');
        seen.set(path, files.length);
        files.push('data:image/'+mime+';base64,'+b.toString('base64'));
      }
      refs[key] = seen.get(path);
    } catch (e) {
      refs[key] = -1;
      console.error('无法打包图片', url, e.message);
    }
  }
  return {refs, files};
}
