'use strict';
// 2026-12-23 (قرار main): سجل الإجراءات ما يتبلعش في صمت.
// تدميري ⇒ يفشل. روتيني ⇒ يكمل + fallback + عدّاد في /api/health.
const path = require('node:path');
const DIR = require('./_drill').mk('auditfb-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const D = require('../db');
const AL = require('../actionlog');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };

// الحالة السليمة
ok(AL.log({ action: 'probe_ok', entity: 'system', entity_id: 'p1' }) === true, '١) سجل شغال: بيرجّع true');
let hcOk = true; try { AL.healthcheck(); } catch (e) { hcOk = false; }
ok(hcOk, '٢) سجل شغال: healthcheck بيعدّي');

// نكسر الكتابة في action_log بس
const orig = D.db.prepare.bind(D.db);
D.db.prepare = (sql) => { if (/INSERT INTO action_log/i.test(String(sql))) throw new Error('boom'); return orig(sql); };
const before = AL.fallbackCount().lines;
ok(AL.log({ action: 'probe_fail', entity: 'system', entity_id: 'p2' }) === false, '٣) سجل واقع: log بيرجّع false');
const after = AL.fallbackCount();
ok(after.lines > before, '٤) السطر اتكتب في ملف fallback (مش ضاع)', 'lines=' + after.lines);
let hcThrew = false; try { AL.healthcheck(); } catch (e) { hcThrew = /اتوقفت/.test(String(e.message)); }
ok(hcThrew, '٥) تدميري: healthcheck بيرمي ⇒ الحذف ما يبدأش');
let mlThrew = false; try { AL.mustLog({ action: 'probe_fail2', entity: 'system', entity_id: 'p3' }); } catch (e) { mlThrew = true; }
ok(mlThrew, '٦) تدميري: mustLog بيرمي');
D.db.prepare = orig;
let hc2 = true; try { AL.healthcheck(); } catch (e) { hc2 = false; }
ok(hc2, '٧) بعد رجوع السجل: healthcheck بيعدّي تاني');

// ٨) التراكم الصامت: أقدم سطر أقدم من ٢٤ ساعة لازم يبان كسبب
{
  const fs = require('node:fs'), path = require('node:path');
  const f = path.join(DIR, 'audit-fallback.log');
  fs.writeFileSync(f, JSON.stringify({ at: new Date(Date.now() - 30 * 3600 * 1000).toISOString(), err: 'x', row: { action: 'old' } }) + '\n');
  const c = AL.fallbackCount();
  ok(c.lines === 1 && c.oldest_age_h >= 29, '٨) fallbackCount بيرجّع عمر أقدم سطر', 'age_h=' + c.oldest_age_h);
}

console.log((bad ? 'FAIL' : 'OK') + ' auditfb — ' + (n - bad) + '/' + n);
process.exit(bad ? 1 : 0);
