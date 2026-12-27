'use strict';
// ============================================================================
// UJ-PLAN-20 — ensure() بيضيف الأعمدة الناقصة على جدول قديم
//   CREATE TABLE IF NOT EXISTS ما بيضيفش أعمدة لجدول موجود؛ الجدول اللي اتولد
//   على نسخة أقدم كان يفضل ناقص وأي قراءة/حفظ تفشل بـ«no such column».
//   الإصلاح: 963a7a8f · الأب: 963a7a8f^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('plan20-');
const D = require('../db');
const TP = require('../transportplans');
let pass = 0, fail = 0;
const CODE = 'UJ-PLAN-20';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
try {
  // جدول بالشكل القديم: ناقص أعمدة كتير
  D.db.exec("DROP TABLE IF EXISTS transport_plans");
  D.db.exec("CREATE TABLE transport_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, party_code TEXT)");
  TP.ensure();
  const cols = D.db.prepare("SELECT name FROM pragma_table_info('transport_plans')").all().map((r) => r.name);
  for (const c of ['est_price', 'est_km', 'share_token', 'parent_id', 'template_id', 'trucks_count']) {
    ok('العمود ' + c + ' اتضاف على الجدول القديم', cols.includes(c), cols);
  }
  // والكتابة بالأعمدة الجديدة بقت شغالة
  let wrote = null;
  try {
    D.db.prepare("INSERT INTO transport_plans (code, status, est_price, est_km, share_token) VALUES (?,?,?,?,?)").run('TP-1', 'مسودة', 1500, 320, 'tok1');
    wrote = D.db.prepare("SELECT est_price, est_km FROM transport_plans WHERE code='TP-1'").get();
  } catch (e) { wrote = e.message; }
  ok('والحفظ بالأعمدة الجديدة بيشتغل', wrote && +wrote.est_price === 1500 && +wrote.est_km === 320, wrote);
} catch (e) { ok('السيناريو بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
