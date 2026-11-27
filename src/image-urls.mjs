import { unified } from 'unified';
import parse from 'remark-parse';
import { visit } from 'unist-util-visit';

export function localImageUrls(markdown) {
  const tree = unified().use(parse).parse(markdown);
  const definitions = new Map();
  visit(tree, 'definition', n => { if (!definitions.has(n.identifier)) definitions.set(n.identifier, n.url); });
  const urls = new Set();
  visit(tree, n => {
    if (n.type === 'image') urls.add(n.url);
    if (n.type === 'imageReference' && definitions.has(n.identifier)) urls.add(definitions.get(n.identifier));
  });
  return Array.from(urls).filter(url => !/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(url));
}
