'use strict';
// test/uj-exp-01-7-unload-gate.test.js — UJ-EXP-01-7 «بوابة التحرك من التحميل»
// معيار الإقفال في الشيت: «افتح #/operations ← نقلة في التحميل → زر تحرك مقفول لحد تسجيل العهدة،
// والسبب مكتوب على الشاشة». التيست بيشغّل كود الشاشة الحقيقي (unloadGateBox) ويقرأ الشجرة الناتجة.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

// ---------- شيم ----------
const mkEl = (tag, attrs, kids) => Object.assign({ tag, attrs: attrs || {}, kids: (kids || []).filter((x) => x != null), style: {}, textContent: '' }, attrs || {});
const h = (tag, attrs, ...kids) => mkEl(tag, attrs, kids);
const textOf = (e) => {
  if (e == null) return '';
  if (Array.isArray(e)) return e.map(textOf).join(' ');
  if (typeof e === 'string' || typeof e === 'number') return String(e);
  let t = e.textContent || '';
  for (const k of (e.kids || [])) t += ' ' + textOf(k);
  return t;
};
const find = (e, pred, out = []) => {
  if (Array.isArray(e)) { for (const k of e) find(k, pred, out); return out; }
  if (e && e.tag) { if (pred(e)) out.push(e); for (const k of (e.kids || [])) find(k, pred, out); }
  return out;
};

// ---------- استخراج unloadGateBox الحقيقي ----------
const iA = SRC.indexOf('      function unloadGateBox(ug, row, reload) {');
const iB = SRC.indexOf('      function moveGateBox(row, mv, reload) {');
ok(iA > 0 && iB > iA, 'لقيت unloadGateBox في app.js', [iA, iB]);
const slice = SRC.slice(iA, iB);

const build = () => {
  const calls = [];
  const api = async (p, o) => { calls.push([p, o]); return { ok: true }; };
  const f = new Function('h', 'api', 'askText', 'toast', 'tr', slice + '\nreturn unloadGateBox;');
  const fn = f(h, api, async () => 'سبب', () => {}, (x) => String(x || ''));
  return { fn, calls };
};

// ---------- ١) الشكل ----------
ok(/stage: 10/.test(slice), 'الزرار بيسجّل المرحلة ١٠ (تحرك للتسليم)');
ok(/disabled: !ug\.can_move/.test(slice), 'الزرار بيتقفل لما الشروط ناقصة');
ok(/required: true/.test(slice), 'السبب مطلوب قبل التسجيل');

// ---------- ٢) مقفول: السبب مكتوب على الشاشة ----------
{
  const { fn } = build();
  const ug = {
    applies: true, can_move: false,
    conditions: [
      { key: 'custody_rec', label: 'العهدة مسجّلة على النقلة (٩)', ok: false, why: 'على النقلة عهدة: سجّل «عهدة» (٩) الأول' },
      { key: 'cust_custody_record', label: 'سجل عهدة ساري على النقلة', ok: false, why: 'مفيش سجل عهدة ساري' },
    ],
    blockers: [{}, {}],
  };
  const box = fn(ug, { code: 'OP-1' }, () => {});
  const txt = textOf(box);
  const btns = find(box, (e) => e.tag === 'button');
  ok(btns.length === 1, 'فيه زرار واحد', btns.length);
  ok(btns[0].disabled === true, 'الزرار مقفول', btns[0].disabled);
  ok(/مش متاح — 2 شرط ناقص/.test(txt), 'العنوان بيقول كام شرط ناقص', txt.slice(0, 80));
  ok(txt.includes('سجّل «عهدة» (٩) الأول'), 'سبب العهدة مكتوب على الشاشة');
  ok(txt.includes('مفيش سجل عهدة ساري'), 'سبب سجل العهدة مكتوب على الشاشة');
  ok(/اقفل الشرط الناقص الأول/.test(txt), 'فيه سطر بيقول للموظف يعمل إيه');
}

// ---------- ٣) مفتوح: الزرار شغال ----------
{
  const { fn } = build();
  const ug = { applies: true, can_move: true, conditions: [{ key: 'custody_rec', label: 'العهدة مسجّلة على النقلة (٩)', ok: true, why: null }], blockers: [] };
  const box = fn(ug, { code: 'OP-1' }, () => {});
  const btns = find(box, (e) => e.tag === 'button');
  ok(btns[0].disabled !== true, 'الزرار شغال لما كل الشروط تمام');
  ok(/جاهزة للتحرك للتسليم/.test(textOf(box)), 'العنوان بيقول جاهزة');
}

// ---------- ٤) مش في مرحلة التحميل: مفيش بوكس ----------
{
  const { fn } = build();
  ok(fn({ applies: false, can_move: false, conditions: [], blockers: [] }, { code: 'OP-1' }, () => {}) === null, 'برّه مرحلة التحميل مفيش بوكس');
  ok(fn(null, { code: 'OP-1' }, () => {}) === null, 'لو النداء فشل مفيش بوكس مكسور');
}

// ---------- ٥) السيرفر ----------
ok(/p\[2\] === 'unload-ready'/.test(SRV), 'السيرفر فيه GET op-stages/:code/unload-ready');
ok(/require\('\.\/custodyflow'\)\.gate\(code\)/.test(SRV), 'بيقرأ بوابة العهدة الحقيقية');
ok(/custodyRequired\(o\)[\s\S]{0,120}has\(code, NUM\.CUSTODY\)/.test(SRV), 'بيتحقق من تسجيل العهدة (٩)');
ok(/applies = st >= NUM\.LOAD && st < NUM\.MOVE_UNLOAD/.test(SRV), 'بيشتغل من التحميل لحد تسجيل التحرك للتسليم');
ok(/can_move: applies && blockers\.length === 0/.test(SRV), 'can_move = مفيش شروط ناقصة');
ok(/OFFICE\.includes\(u\.role\)/.test(SRV) && /forbid\('غير مسموح'\)/.test(SRV), 'محمي بنفس صلاحيات المكتب');

console.log('\nuj-exp-01-7-unload-gate: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
