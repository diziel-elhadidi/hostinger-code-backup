#!/usr/bin/env node
'use strict';
// scripts/dead-modules.js — مين بيستخدم مين: شغال / مش متأكد / ميت مؤكد.
//
// ليه مش grep حرفي: server.js بيحمّل موديولات بـoptReq('./x.js')، وفيه أماكن بتبني المسار
// بمتغيّر. فموديول شغال ممكن ميلاقيش require('./x') حرفي ويتحسب ميت غلط.
//
// القواعد:
//   ١) شغال      — فيه إشارة نصية للمسار (require / optReq / './x.js') في ملف تاني.
//   ٢) مش متأكد  — مفيش إشارة، بس الاسم موجود كنص عريان في ملف فيه مُحمِّل ديناميكي
//                  (يعني ممكن يكون في قايمة أسماء بتتبني وقت التشغيل).
//   ٣) ميت مؤكد  — مفيش إشارة نصية، ومفيش اسم عريان في أي ملف فيه مُحمِّل ديناميكي.
//
// الاستخدام: node scripts/dead-modules.js [اسم موديول ...]
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', '.git', 'public', 'test', 'scripts']);

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, out); continue; }
    if (e.isFile() && e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const files = walk(ROOT, []);
const sources = [];
for (const f of files) { try { sources.push([f, fs.readFileSync(f, 'utf8')]); } catch (e) {} }

// مُحمِّل ديناميكي: require/optReq بغير نص ثابت
const DYN = /(?:require|optReq)\s*\(\s*(?!['"`])/;
const dynFiles = new Set(sources.filter(([, t]) => DYN.test(t)).map(([f]) => f));

function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// سكربتات تشغيل لمرة واحدة (backfill/fix/migrate/...) مش «موديولات ميتة» — بتتشغل بإيد حد وبس
const SCRIPTISH = /^(backfill|fix|migrate|decrypt|apply|chk|seed|docacl|keyvault|wipe|import|export|dump|restore|probe|verify|analyze|scan|oneoff|tmp|patch)/;
const mods = fs.readdirSync(ROOT).filter((n) => n.endsWith('.js') && n !== 'dead-modules.js');
const rows = [];
for (const mod of mods) {
  const base = mod.replace(/\.js$/, '');
  const others = sources.filter(([f]) => path.basename(f) !== mod);
  const refRe = new RegExp("['\"`]\\./" + esc(base) + "(?:\\.js)?['\"`]");
  const nameRe = new RegExp("['\"`]" + esc(base) + "['\"`]");
  const hits = [], bareDyn = [];
  for (const [f, t] of others) {
    if (refRe.test(t)) { hits.push(path.relative(ROOT, f)); continue; }
    if (nameRe.test(t) && dynFiles.has(f)) bareDyn.push(path.relative(ROOT, f));
  }
  const state = hits.length ? 'live' : (bareDyn.length ? 'unsure' : (SCRIPTISH.test(base) ? 'script' : 'dead'));
  rows.push({ mod, base, state, hits, bareDyn });
}

const pick = (s) => rows.filter((r) => r.state === s);
const live = pick('live'), unsure = pick('unsure'), dead = pick('dead'), scripts = pick('script');
console.log('موديولات الجذر: ' + rows.length);
console.log('  شغال: ' + live.length + '  ·  مش متأكد: ' + unsure.length + '  ·  ميت مؤكد (موديول): ' + dead.length + '  ·  سكربت لمرة واحدة: ' + scripts.length);
console.log('  ملفات فيها مُحمِّل ديناميكي: ' + dynFiles.size);

const want = process.argv.slice(2).map((s) => s.replace(/\.js$/, ''));
if (want.length) {
  console.log('\n=== تفصيل ===');
  for (const w of want) {
    const r = rows.find((x) => x.base === w);
    if (!r) { console.log(w + ': مش موجود في الجذر'); continue; }
    let why;
    if (r.hits.length) why = ' ← ' + r.hits.slice(0, 4).join(', ');
    else if (r.bareDyn.length) why = ' ← اسم عريان في ملف بمُحمِّل ديناميكي: ' + r.bareDyn.slice(0, 3).join(', ');
    else why = ' ← مفيش أي إشارة في أي ملف';
    console.log(w + ': ' + r.state + why);
  }
  process.exit(0);
}
console.log('\n=== ميت مؤكد (موديول) ===\n' + (dead.map((r) => r.mod).join('\n') || '(مفيش)'));
console.log('\n=== سكربت لمرة واحدة (مش موديول) ===\n' + (scripts.map((r) => r.mod).join('\n') || '(مفيش)'));
console.log('\n=== مش متأكد ===\n' + (unsure.map((r) => r.mod).join('\n') || '(مفيش)'));
