/**
 * One-off / repeatable: replace fractional Tailwind opacity utilities with solid theme tokens.
 */
import fs from 'fs';
import path from 'path';

const root = path.join(process.cwd(), 'resources', 'js');

function walk(dir, out = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.name === 'node_modules') continue;
        if (e.isDirectory()) walk(p, out);
        else if (/\.(tsx|ts)$/.test(e.name)) out.push(p);
    }
    return out;
}

const pairs = [
    [/bg-primary\/\[0\.03\]/g, 'bg-primary-bg'],
    [/border-primary\/20/g, 'border-primary-border'],
    [/border-primary-border\/70/g, 'border-primary-border'],
    [/bg-muted\/80/g, 'bg-muted'],
    [/bg-muted\/60/g, 'bg-muted'],
    [/bg-muted\/40/g, 'bg-muted'],
    [/bg-muted\/30/g, 'bg-muted'],
    [/bg-muted\/20/g, 'bg-muted'],
    [/bg-primary\/10/g, 'bg-primary-bg'],
    [/bg-primary\/15/g, 'bg-primary-bg'],
    [/bg-primary\/30/g, 'bg-primary-light'],
    [/bg-primary\/60/g, 'bg-primary-light'],
    [/text-primary\/70/g, 'text-primary'],
    [/text-muted-foreground\/80/g, 'text-muted-foreground'],
    [/hover:bg-accent\/50/g, 'hover:bg-muted'],
    [/hover:text-primary\/80/g, 'hover:underline'],
    [/text-muted-foreground\/(?:20|30|40|50|60|70)/g, 'text-muted-foreground'],
    [/hover:bg-destructive\/10/g, 'hover:bg-muted'],
    [/border-primary-border\/50/g, 'border-primary-border'],
    [/border-primary-border\/60/g, 'border-primary-border'],
    [/border-primary-border\/40/g, 'border-primary-border'],
    [/bg-muted\/50/g, 'bg-muted'],
    [/text-text\/60/g, 'text-muted-foreground'],
    [/text-text\/80/g, 'text-text'],
    [/hover:text-text\/70/g, 'hover:text-text'],
    [/bg-foreground\/10/g, 'bg-black/50'],
    [/bg-foreground\/20/g, 'bg-black/50'],
    /* Note: do not map bg-foreground/90 globally — fix primary CTAs to bg-primary + hover:bg-primary-hover per button. */
];

let changed = 0;
for (const file of walk(root)) {
    let c = fs.readFileSync(file, 'utf8');
    const orig = c;
    for (const [re, to] of pairs) c = c.replace(re, to);
    if (c !== orig) {
        fs.writeFileSync(file, c);
        changed++;
    }
}
console.log('Updated files:', changed);
