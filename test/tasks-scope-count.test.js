'use strict';
// 2026-12-19 (طلب المالك): عدّاد التاب لازم يساوي عدد صفوفه — «الكل» = كل الجدول، و«مولّدة» = isAutoCreated(created_by) بس.
// قبل كده: العدّاد 714 (من created_by) والصفوف 825 (لأن الفلتر كان بيعتبر auto_key علامة توليد، وكل بنود الخطة عندها auto_key).
// بنحمّل list.js من غير تشغيل db.js (envguard بيمنع أي require لقاعدة بره بيئة معروفة) — الكود اللي بيتختبر هو applyList الحقيقي.
const fs = require('node:fs'); const path = require('node:path'); const Module = require('node:module');
let fails = 0; const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const file = path.join(__dirname, '..', 'list.js');
const stubDb = { db: { prepare: () => ({ all: () => [], get: () => null, run: () => ({}) }), exec: () => {}, }, noTest: () => '', allRows: () => [], getRow: () => null };
const m = new Module(file, null); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
const realReq = m.require.bind(m);
m.require = (id) => (id === './db' ? stubDb : realReq(id));
m._compile(fs.readFileSync(file, 'utf8'), file);
const LS = m.exports;
ok(typeof LS.applyList === 'function', 'applyList اتحمّلت من list.js');
const isAutoCreated = (v) => { const s = String(v || '').trim(); return ['system', 'instinct', 'النظام', 'EM-097'].includes(s) || /وكيل/.test(s) || /instinct/i.test(s) || /^agent/i.test(s) || /مولّد آلي/.test(s); };
const rows = [
  { code: 'A1', status: 'جديدة', kind: '', created_by: 'instinct-import', auto_key: 'plan:1' },
  { code: 'A2', status: 'جديدة', kind: '', created_by: 'agent', auto_key: 'plan:2' },
  { code: 'A3', status: 'جديدة', kind: '', created_by: 'النظام (مولّد آلي)', auto_key: 'plan:3' },
  { code: 'H1', status: 'جديدة', kind: '', created_by: 'المالك', auto_key: 'plan:4' },
  { code: 'H2', status: 'جديدة', kind: 'تعديل آلي', created_by: 'النظام (تعديل آلي)', auto_key: 'plan:5' },
  { code: 'M1', status: 'جديدة', kind: 'مخرج', created_by: 'main', auto_key: 'plan:6' },
];
const def = { fields: [] };
const q = (s) => new URLSearchParams(s);
const t1 = LS.applyList(rows, def, q('per=500'), { isAutoCreated });
ok(t1.total === 6, 'من غير scope: الإجمالي = كل الجدول (6)');
const t2 = LS.applyList(rows, def, q('per=500&scope=الكل'), { isAutoCreated });
ok(t2.total === 6, 'scope=الكل: الإجمالي = 6 (نفس الجدول)');
const t3 = LS.applyList(rows, def, q('per=500&scope=مولّدة'), { isAutoCreated });
ok(t3.total === 3, 'scope=مولّدة: 3 بس — auto_key لوحده مش علامة توليد آلي');
const t4 = LS.applyList(rows, def, q('per=500&scope=شغل'), { isAutoCreated });
ok(t4.total === 3, 'scope=شغل: 3 (مش مولّد ومش وظيفة دور)');
ok(t3.total + t4.total === 6, 'مولّدة + شغل = الإجمالي — مفيش صف بيضيع ولا بيتعدّ مرتين');
const t5 = LS.applyList(rows, def, q('per=500&scope=فريق AI'), { isAutoCreated });
ok(t5.total === 0, 'scope=فريق AI: صفر (مفيش وظايف دور)');
const t6 = LS.applyList(rows, def, q('per=2&page=0&scope=الكل'), { isAutoCreated });
ok(t6.total === 6 && t6.rows.length === 2, 'الترقيم بيقص الصفحة بس — الإجمالي بيفضل 6');
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
