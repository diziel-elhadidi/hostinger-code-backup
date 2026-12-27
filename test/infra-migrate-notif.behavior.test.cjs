'use strict';
// ============================================================================
// INFRA-MIGRATE-NOTIF — تحميل notify.js تاني مايطبعش «duplicate column name»
//   كل تحميل كان بيحاول ALTER على notifications؛ التاني كان بيرمي duplicate
//   column ويسجّلها في اللوج. الإصلاح: فحص PRAGMA قبل ALTER.
//   الإصلاح: b7ba8ae3 · الأب: fb729785
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('notifmig-');
const D = require('../db');
let pass = 0, fail = 0;
const CODE = 'INFRA-MIGRATE-NOTIF';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
try {
  const NP = require.resolve('../notify');
  require('../notify');                        // تحميل أول
  const errs = [];
  const orig = console.error;
  console.error = (...a) => { try { errs.push(a.map((x) => String(x)).join(' ')); } catch (e) {} };
  delete require.cache[NP];
  let threw = null;
  try { require('../notify'); } catch (e) { threw = e; }   // تحميل تاني
  console.error = orig;
  ok('التحميل التاني ماوقعش', !threw, threw && threw.message);
  const dup = errs.filter((l) => /duplicate column/i.test(l));
  ok('ومفيش «duplicate column name» في اللوج', dup.length === 0, dup.slice(0, 2));
  const cols = D.db.prepare("SELECT name FROM pragma_table_info('notifications') WHERE name IN ('kind','ref_type','ref_code')").all().map((r) => r.name);
  ok('والأعمدة التلاتة موجودة مرة واحدة', cols.length === 3, cols);
  const NT = require('../notify');
  let sent = null;
  try { sent = NT.notify([1], { title: 'اختبار', body: 'اختبار', tag: 'notifmig' }); } catch (e) { sent = e.message; }
  ok('وإرسال إشعار شغال بعد التحميل التاني', typeof sent !== 'string', sent);
} catch (e) { ok('السيناريو بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
