'use strict';
// ============================================================================
// test/DEF-156-actlog-unified-activity.test.cjs — DEF-156 (UJ-SOP-9)
//   البند: سجل تشغيل = «سجل تدقيق وسجل نشاط موحد لكل فعل».
//   الواقع قبل الإصلاح: actlog.list كان بيجمع audit + backup_log + email_log،
//   وسجل النشاط الميداني action_log مكانش مدموج.
//   node test/DEF-156-actlog-unified-activity.test.cjs
// ============================================================================
const { boot, harness } = require('./_ujops');
const { D } = boot('def-156-actlog');
const H = harness();
const AL = require('../actlog');
const ALOG = require('../actionlog');

(async () => {
  try { ALOG.log({ action: 'update', entity: 'operations', entity_id: 'OP-2026-901', username: 'ops-156', role: 'operations', surface: 'api', ok: true }); } catch (e) { console.log('  (actionlog: ' + e.message + ')'); }
  const u = { username: 'admin', role: 'admin' };
  const out = AL.list(u, new URLSearchParams(''));
  H.ok('DEF-156: السجل بيرجّع صفوف', Array.isArray(out.rows) && out.rows.length > 0, 'rows=' + (out.rows || []).length);
  const srcs = new Set((out.rows || []).map(r => r.src));
  H.ok('DEF-156: فيه مصدر «نشاط» (action_log) مدموج', srcs.has('نشاط'), 'srcs=' + Array.from(srcs).join(','));
  H.ok('DEF-156: فيه مصدر «تدقيق» (audit) زي ما هو', srcs.has('تدقيق'), 'srcs=' + Array.from(srcs).join(','));
  H.ok('DEF-156: صف النشاط بيحمل الكيان والكود', (out.rows || []).some(r => r.src === 'نشاط' && r.entity === 'operations'), 'OP-2026-901');
  H.ok('DEF-156: الترتيب الزمني محفوظ', (() => { const a = (out.rows || []).map(r => String(r.at)); return a.every((x, i) => i === 0 || a[i - 1] >= x); })());
  H.done();
})();
