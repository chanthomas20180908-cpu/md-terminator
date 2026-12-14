import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../src/themes.css', import.meta.url), 'utf8');

function luminance(hex) {
  const channels = hex.match(/../g).map(pair => parseInt(pair, 16) / 255);
  const [r, g, b] = channels.map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

test('code syntax colors remain legible on every theme’s code background', () => {
  const themes = [...css.matchAll(/(:root[^{}]*)\s*\{([^{}]*--code-bg:[^{}]*)\}/g)];
  assert.equal(themes.length, 5);
  for (const [, theme, block] of themes) {
    const colors = Object.fromEntries([...block.matchAll(/--([\w-]+): #([0-9a-f]{6});/gi)].map(m => [m[1], luminance(m[2])]));
    for (const token of ['hl-keyword', 'hl-string', 'hl-number', 'hl-comment']) {
      assert.ok((colors[token] + .05) / (colors['code-bg'] + .05) >= 4.5, theme + ' ' + token);
    }
  }
});
