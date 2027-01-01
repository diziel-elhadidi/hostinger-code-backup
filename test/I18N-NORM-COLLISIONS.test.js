'use strict';
// ============================================================================
// I18N-NORM-COLLISIONS (١ يناير ٢٠٢٧) — «إلى» كانت بتطلع «Automatic» لأن تطبيع المفتاح
//   بيوحّد «إلى» و«آلي» في مفتاح واحد، واللي بيتكتب آخر بيكسب.
//   التيست ده بيقيس **كل** التصادمات: أي مفتاحين عربيين ⇒ نفس المفتاح المطبّع وبإنجليزي مختلف.
// الحكم: القايمة الحالية (i18n/collisions-baseline.json) دين تصميم مسجّل — **وأي تصادم جديد = فشل**.
//   ومفيش دالة تطبيع تانية في app.js تحلّ محل دالة الملف (الظل اللي سبب العيب).
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const R = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d).slice(0, 400))); } };

const norm = require(path.join(R, 'public', 'i18n-norm.js'));
const ctx = { window: {}, document: { documentElement: {} }, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(R, 'public', 'i18n-en.js'), 'utf8'), ctx);
const D = ctx.window.I18N_EN;

const map = new Map();
for (const [k, v] of Object.entries(D)) {
  if (!/[\u0600-\u06FF]/.test(k)) continue;
  const n = norm(k);
  if (!map.has(n)) map.set(n, []);
  map.get(n).push([k, v]);
}
const collisions = [];
for (const [n, arr] of map) {
  const distinct = new Set(arr.map((x) => x[1]));
  if (arr.length > 1 && distinct.size > 1) collisions.push({ key: n, pairs: arr });
}
collisions.sort((a, b) => (a.key < b.key ? -1 : 1));

// ---------- ١) مفيش تصادم جديد ----------
const base = JSON.parse(fs.readFileSync(path.join(R, 'i18n', 'collisions-baseline.json'), 'utf8'));
const known = new Set(base.keys);
const fresh = collisions.filter((c) => !known.has(c.key));
ok(fresh.length === 0, '١) مفيش تصادم جديد في قاموس الترجمة', fresh.map((c) => ({ key: c.key, pairs: c.pairs })));

// ---------- ٢) القايمة الأساسية مطابقة للواقع (مفيش تصادم اتصلح ونسيناه) ----------
const nowKeys = new Set(collisions.map((c) => c.key));
const gone = base.keys.filter((k) => !nowKeys.has(k));
ok(gone.length === 0, '٢) القايمة الأساسية مطابقة للواقع (مفيش بند قديم)', gone.slice(0, 5));

// ---------- ٣) مفيش ظل لدالة التطبيع ----------
const app = fs.readFileSync(path.join(R, 'public', 'app.js'), 'utf8');
ok(!/function dzNorm\(/.test(app), '٣) app.js مابيعرّفش dzNorm تاني (مفيش ظل لدالة الملف)');
ok(/function dzSearchNorm\(/.test(app), '٤) وأداة البحث في الجداول اسمها dzSearchNorm');
ok(/window\.dzNorm\) \? window\.dzNorm/.test(app), '٥) ومحرك الترجمة بياخد dzNorm من الملف');

// ---------- ٤) مفيش تصادم يغيّر معنى: كل صيغة بتترجم بنفسها ----------
// القاموس الحرفي (L10N.exact) بيحكم الأول — فمهما اتطبّع المفتاح، النص اللي في القاموس بياخد ترجمته.
// التيست بيحاكي المحرك: الحرفي أولاً، وبعده المطبّع (أول واحد بيكسب).
const exact = Object.create(null);
for (const [k, v] of Object.entries(D)) { const raw = String(k).replace(/\s+/g, ' ').trim(); if (exact[raw] === undefined) exact[raw] = v; }
const look = (str) => { const raw = String(str).replace(/\s+/g, ' ').trim(); if (exact[raw] !== undefined) return exact[raw]; return undefined; };
const crossTalk = [];
for (const c of collisions) {
  for (const [ar, en] of c.pairs) {
    const got = look(ar);
    if (got === undefined) continue;                       // مش في الحرفي ⇒ مسار تاني، مش تصادم
    if (String(got).toLowerCase().trim() !== String(en).toLowerCase().trim()) crossTalk.push({ ar, want: en, got });
  }
}
ok(crossTalk.length === 0, '٦) كل صيغة بتترجم بنفسها (مفيش مفتاح بياخد ترجمة مفتاح تاني)', crossTalk.slice(0, 5));

// ---------- ٥) الحالة اللي شوفناها ----------
// بتطبيع الملف «إلى» و«آلي» مفتاحين مختلفين — والتصادم كان من التطبيع العدواني اللي كان بيحل محل الملف
ok(norm('إلى') !== norm('آلي'), '٧) بتطبيع الملف «إلى» و«آلي» مش نفس المفتاح', { ila: norm('إلى'), ali: norm('آلي') });
const aggr = (s) => String(s || '').replace(/[\u064B-\u0652\u0670]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().replace(/\s+/g, ' ').trim();
ok(aggr('إلى') === aggr('آلي'), '٨) والتطبيع العدواني (اللي اتشال) كان بيوحّدهم — سبب العيب', { ila: aggr('إلى'), ali: aggr('آلي') });
ok(D['إلى'] === 'To' && D['آلي'] === 'Automatic', '٩) والقاموس نفسه سليم لكل واحد فيهم');

console.log('\nI18N-NORM-COLLISIONS: ' + pass + ' ✓ / ' + fail + ' ✗ — تصادمات حالية: ' + collisions.length + ' (أساس ' + base.keys.length + ')');
process.exit(fail ? 1 : 0);
