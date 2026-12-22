#!/usr/bin/env node
'use strict';
// scripts/dead-modules.js — مين بيستخدم مين: شغال / مش متأكد / ميت مؤكد / entrypoint / سكربت.
//
// ليه مش grep حرفي: server.js بيحمّل موديولات بـoptReq('./x.js')، وفيه أماكن بتبني المسار
// بمتغيّر. فموديول شغال ممكن ميلاقيش require('./x') حرفي ويتحسب ميت غلط.
//
// الحالات:
//   entry   — نقطة تشغيل: package.json (main + scripts) أو PassengerStartupFile في .htaccess.
//             مفيش حاجة بتعمل require ليها وده طبيعي — Passenger/الـCLI بيشغّلها.
//   live    — فيه إشارة نصية للمسار (require / optReq / './x.js') في ملف تاني.
//   unsure  — مفيش إشارة، بس الاسم موجود كنص عريان في ملف فيه مُحمِّل ديناميكي.
//   script  — سكربت تشغيل لمرة واحدة (backfill/fix/migrate/...) — بتتشغل بإيد، مش موديول.
//   dead    — مفيش أي إشارة، ومش entrypoint، ومش سكربت.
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

// ---- نقاط التشغيل ----
const entries = new Map();   // basename -> why
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  if (pkg.main) entries.set(path.basename(String(pkg.main)), 'package.json main');
  for (const cmd of Object.values(pkg.scripts || {})) {
    const m = String(cmd).match(/(?:^|\s)node\s+([^\s;&|]+\.js)/);
    if (m) entries.set(path.basename(m[1]), 'package.json scripts');
  }
} catch (e) {}
// PassengerStartupFile — في .htaccess بتاع المجال (لو موجود حوالين الشجرة)
for (const rel of ['.htaccess', '../public_html/.htaccess', '../../public_html/.htaccess']) {
  try {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const m = txt.match(/PassengerStartupFile\s+(\S+)/i);
    if (m) entries.set(path.basename(m[1]), 'PassengerStartupFile (' + rel + ')');
  } catch (e) {}
}

const files = walk(ROOT, []);
const sources = [];
for (const f of files) { try { sources.push([f, fs.readFileSync(f, 'utf8')]); } catch (e) {} }

const DYN = /(?:require|optReq)\s*\(\s*(?!['"`])/;
const dynFiles = new Set(sources.filter(([, t]) => DYN.test(t)).map(([f]) => f));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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
  let state;
  if (entries.has(mod)) state = 'entry';
  else if (hits.length) state = 'live';
  else if (bareDyn.length) state = 'unsure';
  else if (SCRIPTISH.test(base)) state = 'script';
  else state = 'dead';
  rows.push({ mod, base, state, hits, bareDyn, why: entries.get(mod) || '' });
}

const pick = (s) => rows.filter((r) => r.state === s);
const live = pick('live'), unsure = pick('unsure'), dead = pick('dead'), scripts = pick('script'), entry = pick('entry');
console.log('موديولات الجذر: ' + rows.length);
console.log('  شغال: ' + live.length + '  ·  ميت مؤكد: ' + dead.length + '  ·  مش متأكد: ' + unsure.length +
  '  ·  entrypoint: ' + entry.length + '  ·  سكربت لمرة واحدة: ' + scripts.length);
console.log('  ملفات فيها مُحمِّل ديناميكي: ' + dynFiles.size);
if (entry.length) console.log('  entrypoints: ' + entry.map((r) => r.mod + ' (' + r.why + ')').join(' · '));

const want = process.argv.slice(2).map((s) => s.replace(/\.js$/, ''));
if (want.length) {
  console.log('\n=== تفصيل ===');
  for (const w of want) {
    const r = rows.find((x) => x.base === w);
    if (!r) { console.log(w + ': مش موجود في الجذر'); continue; }
    let why;
    if (r.state === 'entry') why = ' ← ' + r.why;
    else if (r.hits.length) why = ' ← ' + r.hits.slice(0, 4).join(', ');
    else if (r.bareDyn.length) why = ' ← اسم عريان في ملف بمُحمِّل ديناميكي: ' + r.bareDyn.slice(0, 3).join(', ');
    else why = ' ← مفيش أي إشارة في أي ملف';
    console.log(w + ': ' + r.state + why);
  }
  process.exit(0);
}
console.log('\n=== ميت مؤكد ===\n' + (dead.map((r) => r.mod).join('\n') || '(مفيش)'));
console.log('\n=== مش متأكد ===\n' + (unsure.map((r) => r.mod).join('\n') || '(مفيش)'));
