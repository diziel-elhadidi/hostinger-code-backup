'use strict';
// 2026-12-19 (قرار المستخدم): التصنيف من المنشئ — بشري = المالك أو مستخدم حقيقي · مولّد = isAutoCreated/main/النظام · والباقي «محتاج مراجعة».
const fs = require('node:fs'); const path = require('node:path'); const Module = require('node:module');
let fails = 0; const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const file = path.join(__dirname, '..', 'list.js');
const stubDb = { db: { prepare: () => ({ all: () => [], get: () => null, run: () => ({}) }), exec: () => {} }, noTest: () => '' };
const m = new Module(file, null); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
const realReq = m.require.bind(m); m.require = (id) => (id === './db' ? stubDb : realReq(id));
m._compile(fs.readFileSync(file, 'utf8'), file);
const LS = m.exports;
ok(typeof LS.applyList === 'function', 'applyList اتحمّلت من list.js');
const isAutoCreated = (v) => { const s = String(v || '').trim(); return ['system', 'instinct', 'النظام', 'EM-097'].includes(s) || /وكيل/.test(s) || /instinct/i.test(s) || /^agent/i.test(s) || /مولّد آلي/.test(s) || /^main$/i.test(s) || /^النظام/.test(s); };
const USERS = new Set(['المالك', 'ahmed']);
const isHumanCreated = (v) => { const s = String(v || '').trim(); if (!s || isAutoCreated(s)) return false; return USERS.has(s.toLowerCase()) || USERS.has(s); };
const rows = [
  { code: 'A1', status: 'جديدة', kind: '', created_by: 'instinct-import' },
  { code: 'A2', status: 'جديدة', kind: '', created_by: 'agent' },
  { code: 'A3', status: 'جديدة', kind: '', created_by: 'النظام (مولّد آلي)' },
  { code: 'A4', status: 'جديدة', kind: 'تعديل آلي', created_by: 'النظام (تعديل آلي)' },
  { code: 'A5', status: 'جديدة', kind: '', created_by: 'main' },
  { code: 'H1', status: 'جديدة', kind: '', created_by: 'المالك' },
  { code: 'H2', status: 'جديدة', kind: '', created_by: 'ahmed' },
  { code: 'R1', status: 'جديدة', kind: '', created_by: 'مجهول' },
];
const def = { fields: [] }; const q = (s) => new URLSearchParams(s);
const opt = { isAutoCreated, isHumanCreated };
const t = (sc) => LS.applyList(rows, def, q('per=500' + (sc ? '&scope=' + encodeURIComponent(sc) : '')), opt).total;
ok(t('') === 8, 'من غير scope: الإجمالي = 8');
ok(t('الكل') === 8, 'scope=الكل: 8');
ok(t('مولّدة') === 5, 'مولّدة = 5 (instinct-import · agent · النظام ×2 · main)');
ok(t('شغل') === 2, 'بشري = 2 (المالك · ahmed) — النظام وmain مش بشر');
ok(t('مراجعة') === 1, 'محتاج مراجعة = 1 (منشئ مجهول)');
ok(t('مولّدة') + t('شغل') + t('مراجعة') === 8, 'مولّد + بشري + مراجعة = الإجمالي');
ok(t('فريق AI') === 0, 'فريق AI = 0 (مفيش وظايف دور)');
const t6 = LS.applyList(rows, def, q('per=2&page=0&scope=الكل'), opt);
ok(t6.total === 8 && t6.rows.length === 2, 'الترقيم بيقص الصفحة بس — الإجمالي 8');
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
