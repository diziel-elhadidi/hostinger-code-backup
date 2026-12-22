#!/usr/bin/env node
'use strict';
// scripts/dead-modules.js — مين بيستخدم مين: موديولات ميتة مقابل شغالة مقابل مش متأكد.
//
// ليه مش grep حرفي: `server.js:24` بيحمّل موديولات بـ`optReq('./x.js')` — نداء نصي ديناميكي.
// فموديول شغال تمامًا ممكن ميلاقيش `require('./x')` حرفي، ويتحسب «ميت» غلط.
//
// القواعد (بترتيب الأولوية):
//   ١) شغال        — فيه إشارة نصية للموديول (require / optReq / import / اسم الملف كنص) في ملف تاني.
//   ٢) مش متأكد    — مفيش إشارة نصية، بس فيه مكان في الكود بيبني المسار ديناميكيًا (require بمتغيّر،
//                    optReq بمتغيّر، حلقة على قايمة أسماء) — يعني ممكن يتوصل من مكان مش ظاهر.
//   ٣) ميت مؤكد    — مفيش إشارة نصية ومفيش مُحمِّل ديناميكي ممكن يوصله.
//
// الاستخدام:
//   node scripts/dead-modules.js            # ملخص + القوايم التلاتة
//   node scripts/dead-modules.js a b c      # تفصيل موديولات بالاسم
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SELF = 'dead-modules.js';
const SKIP_DIRS = new Set(['node_modules', '.git', 'public', 'test', 'scripts']);

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(p, out); continue; }
    if (e.isFile() && e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const files = walk(ROOT, []);
const sources = new Map();   // abs path -> text
for (const f of files) { try { sources.set(f, fs.readFileSync(f, 'utf8')); } catch (e) {} }

// ملفات الجذر = المرشحين
const rootMods = fs.readdirSync(ROOT).filter((n) => n.endsWith('.js') && n !== SELF);

// كل النصوص اللي فيها أسماء ملفات/مسارات
const allText = Array.from(sources.values()).join('\n');

// هل فيه مُحمِّل ديناميكي؟ (require/optReq بمتغيّر مش نص)
const DYNAMIC_LOADERS = [
  /require\s*\(\s*(?!['"`])/,        // require(x) — مش require('x')
  /optReq\s*\(\s*(?!['"`])/,         // optReq(x)
  /require\s*\(\s*['"`][^'"`]*['"`]\s*\+/,  // require('./a' + b)
  /optReq\s*\(\s*['"`][^'"`]*['"`]\s*\+/,
];
const hasDynamic = DYNAMIC_LOADERS.some((re) => re.test(allText));

const rows = [];
for (const mod of rootMods) {
  const base = mod.replace(/\.js$/, '');
  const others = Array.from(sources.entries()).filter(([f]) => path.basename(f) !== mod);
  const patterns = [
    new RegExp("require\\s*\\(\\s*['\"`]\\./" + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "(\\.js)?['\"`]"),
    new RegExp("optReq\\s*\\(\\s*['\"`]\\./" + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "(\\.js)?['\"`]"),
    new RegExp("['\"`]" + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "\\.js['\"`]"),
  ];
  const hits = [];
  for (const [f, txt] of others) {
    if (patterns.some((re) => re.test(txt))) hits.push(path.relative(ROOT, f));
  }
  // اسم الموديول كسلسلة نصية عريانة (ممكن يكون في قايمة أسماء)
  const bareName = new RegExp("['\"`]" + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "['\"`]");
  const bareHit = others.some(([, txt]) => bareName.test(txt));
  let state = 'dead';
  if (hits.length) state = 'live';
  else if (hasDynamic || bareHit) state = 'unsure';
  rows.push({ mod, base, state, hits, bareHit });
}

const by = (s) => rows.filter((r) => r.state === s);
const live = by('live'), unsure = by('unsure'), dead = by('dead');
console.log('موديولات الجذر: ' + rows.length);
console.log('  شغال: ' + live.length + '  ·  مش متأكد: ' + unsure.length + '  ·  ميت مؤكد: ' + dead.length);
console.log('  فيه مُحمِّل ديناميكي في المشروع: ' + (hasDynamic ? 'أيوه — فـ«ميت مؤكد» معناها مفيش إشارة نصية ولا اسم عريان' : 'لأ'));

const want = process.argv.slice(2).map((s) => s.replace(/\.js$/, ''));
if (want.length) {
  console.log('\n=== تفصيل ===');
  for (const w of want) {
    const r = rows.find((x) => x.base === w);
    if (!r) { console.log(w + ': مش موجود في الجذر'); continue; }
    console.log(w + ': ' + r.state + (r.hits.length ? ' ← ' + r.hits.slice(0, 4).join(', ') : '') + (r.bareHit ? ' (الاسم موجود كنص عريان)' : ''));
  }
  process.exit(0);
}
console.log('\n=== ميت مؤكد ===\n' + (dead.map((r) => r.mod).join('\n') || '(مفيش)'));
console.log('\n=== مش متأكد (محتاج فحص يدوي) ===\n' + (unsure.map((r) => r.mod).join('\n') || '(مفيش)'));
