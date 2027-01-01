#!/usr/bin/env node
'use strict';
// ops/cleanup-guard.js — بوابة قبل أي حذف على السيرفر (أمر main 2026-12-20 بعد عطل dashboard).
// السبب: hbuilds/versions/<ver> مش «بناء قديم» — hbuilds/current سيملينك عليه، ومسحه وقّع برود.
// الاستخدام: node ops/cleanup-guard.js <path> [<path> ...]
//   exit 0 = كل المسارات مسموح حذفها · exit 1 = واحد أو أكتر ممنوع (وبيطبع السبب)
const fs = require('node:fs');
const path = require('node:path');

// جذر الدومينات: من DZ_DOMAINS_ROOT لو موجود (للاختبارات)، وإلا HOME/domains
function domainsRoot() {
  const r = process.env.DZ_DOMAINS_ROOT;
  if (r) return path.resolve(r);
  return path.join(process.env.HOME || '/home/u203575446', 'domains');
}

// أي مسار جواه واحد من دول ممنوع يتحذف، هو أو أي أب/ابن ليه
const PROTECTED_DIRS = ['hbuilds', 'ops-data', 'public_html', 'nodejs', 'last-source', 'backups', 'backups-protected', 'backups-archive'];

function real(p) { try { return fs.realpathSync(p); } catch (e) { return path.resolve(p); } }

// كل السيملينكات اللي في domains — أي هدف ليها محمي
function symlinkTargets() {
  const out = new Set();
  const walk = (dir, depth) => {
    if (depth > 4) return;
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isSymbolicLink()) {
        try { out.add(real(p)); } catch (x) {}
      } else if (e.isDirectory() && !['node_modules', '.git'].includes(e.name)) walk(p, depth + 1);
    }
  };
  walk(domainsRoot(), 0);
  return out;
}

function verdict(target, links) {
  const t = real(target);
  const DOMAINS = domainsRoot();
  const rel = path.relative(DOMAINS, t);
  const inDomains = !rel.startsWith('..') && !path.isAbsolute(rel);
  if (inDomains) {
    const parts = rel.split(path.sep);
    // domains/<site>/<protected...> أو أي مسار تحته
    for (const seg of parts.slice(1)) {
      if (PROTECTED_DIRS.includes(seg)) return { ok: false, why: 'محمي: داخل ' + seg + ' جوه دومين (' + t + ')' };
    }
  }
  if (links.has(t)) return { ok: false, why: 'محمي: ده هدف سيملينك (مثال hbuilds/current) — ' + t };
  for (const l of links) {
    if (l.startsWith(t + path.sep)) return { ok: false, why: 'محمي: جواه هدف سيملينك — ' + l };
  }
  return { ok: true, why: 'مسموح' };
}

function main(argv) {
  const paths = argv.slice(2).filter((x) => x && x !== '--');
  if (!paths.length) { console.log('الاستخدام: node ops/cleanup-guard.js <path> [...]'); return 2; }
  const links = symlinkTargets();
  let bad = 0;
  for (const p of paths) {
    const v = verdict(p, links);
    if (!v.ok) bad++;
    console.log((v.ok ? 'OK ' : 'REFUSED ') + p + ' — ' + v.why);
  }
  console.log('النتيجة: ' + (paths.length - bad) + ' مسموح / ' + bad + ' ممنوع');
  return bad ? 1 : 0;
}

if (require.main === module) process.exit(main(process.argv));
module.exports = { verdict, symlinkTargets, real, PROTECTED_DIRS, domainsRoot };
