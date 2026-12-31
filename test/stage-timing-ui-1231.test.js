'use strict';
// ============================================================================
// test/stage-timing-ui-1231.test.js — شاشة المراحل × التوقيت
//   الشكوى: السيرفر بيرجّع timing.stages (ميعاد · مهلة · حالة · تأخير) من stagetiming.js
//   والشاشة كانت بتعرض الوقت الفعلي والمصدر بس.
//   الفحص: بيشغّل stageEventsPanel الحقيقية في DOM على نقلة وهمية، والـAPI بيرجّع
//   timing فيه مرحلة متأخرة ومرحلة داخل المهلة، وبيقرا الـDOM:
//    ١) عمود «الميعاد (SLA)» موجود وفيه الميعاد الحقيقي.
//    ٢) المرحلة المتأخرة بتعرض «متأخرة N د» بالدقايق الحقيقية.
//    ٣) المرحلة داخل المهلة بتعرض حالتها والباقي.
//    ٤) الوقت الفعلي لسه معروض (مفيش كسر).
//   التشغيل: node test/stage-timing-ui-1231.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 45000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const NOW = '2026-12-31T09:00:00+02:00';
const RESP = {
  code: 'OP-T1', can_write: true,
  names: { 1: 'استلام الطلب', 2: 'الإسناد', 3: 'التحميل' },
  stages: [{ stage: 1, event_at: '2026-12-31T07:00:00+02:00', by_user: 'qa.admin' }],
  timing: { code: 'OP-T1', now: NOW, rule: 'x', stages: [
    { stage: 1, due_at: '2026-12-31T11:00:00+02:00', sla_min: 240, state: 'في الموعد', remaining_min: 120 },
    { stage: 2, due_at: '2026-12-31T08:00:00+02:00', sla_min: 480, state: 'داخل المهلة', remaining_min: 45 },
    { stage: 3, due_at: '2026-12-31T05:00:00+02:00', sla_min: 1440, state: 'متأخرة', late_min: 180 }
  ] }
};
const META = { user: { name: 'مدير', username: 'qa.admin', role: 'admin', is_owner: true, id: 1, prefs: {} }, entities: {}, lists: { trip_types: [], truck_types: [], weight_ranges: [] }, features: {}, settings: {}, kinds: {}, attach: { kinds: [] }, is_test_env: false, roles: ['admin'], app: '' };

const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>',
  { url: 'https://dashboard.diziel.app/#/operations', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async (u) => {
  const url = String(u);
  let out = {};
  if (/op-stages\/[^/]+\/move-ready/.test(url)) out = { stage_no: 1, can_move: false, conditions: [], blockers: [] };
  else if (/unload-ready/.test(url)) out = { applies: false };
  else if (/op-stages\//.test(url)) out = RESP;
  return { ok: true, status: 200, json: async () => out, text: async () => JSON.stringify(out) };
};
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await new Promise((r) => setTimeout(r, 60));
  run(`S.meta = ${JSON.stringify(META)};`);
  try { run(`(function(){ var m=document.getElementById('main'); if(!m){ m=document.createElement('div'); m.id='main'; document.body.appendChild(m); } m.appendChild(stageEventsPanel({ code: 'OP-T1', status: 'جاري التنفيذ' })); })();`); } catch (e) { ok(false, '٠) اللوحة اترسمت', e && e.message); }
  await new Promise((r) => setTimeout(r, 400));
  const t = String((w.document.getElementById('main') || {}).textContent || '');
  const norm = (s) => s.replace(/\u00a0/g, ' ');
  const txt = norm(t);
  ok(txt.indexOf('الميعاد (SLA)') >= 0, '١) عمود «الميعاد (SLA)» موجود', txt.slice(0, 200));
  ok(/240/.test(txt), '٢) الـSLA بالدقايق ظاهر (240)', txt.slice(0, 200));
  ok(/متأخرة\s*180\s*د/.test(txt), '٣) المرحلة المتأخرة بتعرض «متأخرة 180 د»', txt.slice(0, 300));
  ok(/داخل المهلة/.test(txt) && /باقي\s*45\s*د/.test(txt), '٤) المرحلة داخل المهلة بتعرض الباقي (45 د)', txt.slice(0, 300));
  ok(/في الموعد/.test(txt), '٥) المرحلة في الموعد ظاهرة', txt.slice(0, 300));
  ok(txt.indexOf('qa.admin') >= 0, '٦) المصدر (الوقت الفعلي) لسه معروض', txt.slice(0, 300));
  console.log(`\nSTAGE-TIMING-UI: ${pass} ✓ / ${fail} ✗`);
  process.exit(fail ? 1 : 0);
})();
