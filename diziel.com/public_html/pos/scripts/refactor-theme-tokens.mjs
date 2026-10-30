/**
 * Normalize Tailwind semantic classes → project tokens (bg-bg, text-text, border-primary-border).
 * Run: node scripts/refactor-theme-tokens.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..', 'resources', 'js');

const MARK_TPF = '__MARK_TPF__';
const MARK_TSF = '__MARK_TSF__';

function walk(dir, acc = []) {
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, name.name);
    if (name.isDirectory()) walk(p, acc);
    else if (p.endsWith('.tsx')) acc.push(p);
  }
  return acc;
}

function transform(src) {
  let s = src;
  s = s.replace(/text-primary-foreground/g, MARK_TPF);
  s = s.replace(/text-secondary-foreground/g, MARK_TSF);

  s = s.replace(/ring-offset-background/g, 'ring-offset-bg');
  s = s.replace(/ring-offset-card/g, 'ring-offset-bg');

  s = s.replace(/border-border\//g, 'border-primary-border/');
  s = s.replace(/divide-border\//g, 'divide-primary-border/');
  s = s.replace(/\bborder-border\b/g, 'border-primary-border');
  s = s.replace(/\bdivide-border\b/g, 'divide-primary-border');

  s = s.replace(/\bbg-background\b/g, 'bg-bg');
  s = s.replace(/\bbg-card\b/g, 'bg-bg');
  s = s.replace(/\btext-card-foreground\b/g, 'text-text');
  s = s.replace(/\btext-popover-foreground\b/g, 'text-text');
  s = s.replace(/\btext-foreground\b/g, 'text-text');

  s = s.replace(/\bhover:text-foreground\b/g, 'hover:text-text');
  s = s.replace(/\baria-expanded:text-foreground\b/g, 'aria-expanded:text-text');

  s = s.replace(/hover:bg-primary\/90/g, 'hover:bg-primary-hover');
  s = s.replace(/bg-primary\/90/g, 'bg-primary-hover');

  s = s.replace(new RegExp(MARK_TPF, 'g'), 'text-primary-foreground');
  s = s.replace(new RegExp(MARK_TSF, 'g'), 'text-secondary-foreground');
  return s;
}

const files = walk(root);
let n = 0;
for (const f of files) {
  const before = fs.readFileSync(f, 'utf8');
  const after = transform(before);
  if (after !== before) {
    fs.writeFileSync(f, after, 'utf8');
    n++;
  }
}
console.log('Updated', n, 'files');
