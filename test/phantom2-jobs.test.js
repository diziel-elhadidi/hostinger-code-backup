'use strict';
// ============================================================================
// إثبات سلوك — المسارات اللي بيلفّوا على كل الجداول: ٢١ ديسمبر ٢٠٢٦
//
//   ١) retention     — المسح الدوري: يمسح القديم بس
//   ٢) backupx       — النسخة بتتعمل وتفتح وفيها نفس عدد الصفوف
//   ٣) previewRestore— الاستعادة بتقرا نفس الجداول (نسخة ← أعداد ← مقارنة بالحالي)
//   ٤) account-delete— حذف حساب موظف: البيانات بتتمسح والحساب بيتقفل
//
//   node test/phantom2-jobs.test.js
// ============================================================================
const H = require('./_evharness').boot('phantom2j');
const { ok, ins, db } = H;
const iso = (ms) => new Date(ms).toISOString();
const DAY = 86400000;

(async () => {
  // ---------- ١) retention ----------
  H.T.item = 'retention';
  const oldUser = H.user('ev-old', 'operations', { email: 'old@example.test', phone: '01000000777', active: 0, closed_at: iso(Date.now() - 60 * DAY), last_login: iso(Date.now() - 1000 * DAY) });
  const newUser = H.user('ev-new', 'operations', { email: 'new@example.test', phone: '01000000778', last_login: iso(Date.now()) });
  const R = require('../retention');
  const d = R.dry();
  ok('المسح الجاف بيلاقي حساب واحد قديم على الأقل', d.a >= 1, JSON.stringify(d));
  // 2026-12-21 (بند ٤٩٠ + قرار محمد): الحذف التلقائي مقفول افتراضيًا. التيست بيثبت القفل،
  // وبعدين بيفتح المفتاح صراحةً عشان يختبر المسح نفسه، وبيرجّع الإعداد زي ما كان.
  let _locked = null; try { R.run(); } catch (e) { _locked = String((e && e.message) || e); }
  ok('الحذف التلقائي مقفول افتراضيًا (قرار المالك)', /مقفول/.test(_locked || ''), _locked);
  const _D = require('../db'); const _prev = (_D.getSettings() || {}).retention_enforce;
  _D.setSetting('retention_enforce', '1');
  if (!require('../retentiongate').enforceOn(_D.getSettings())) _D.setSetting('retention_enforce', 'on');
  ok('المفتاح اتفتح صراحةً للاختبار', require('../retentiongate').enforceOn(_D.getSettings()));
  R.run();
  try { _D.setSetting('retention_enforce', _prev == null ? '' : _prev); } catch (e) {}
  const a = db.prepare('SELECT email, phone, anonymized_at, active FROM users WHERE id=?').get(oldUser);
  const b = db.prepare('SELECT email, phone, anonymized_at FROM users WHERE id=?').get(newUser);
  ok('الحساب القديم: الإيميل والتليفون اتمسحوا واتعلم عليه anonymized_at', a && a.email === null && a.phone === null && a.anonymized_at != null, JSON.stringify(a));
  ok('الحساب الجديد زي ما هو (الإيميل والتليفون موجودين)', b && b.email === 'new@example.test' && b.phone === '01000000778' && b.anonymized_at == null, JSON.stringify(b));

  // ---------- ٢) النسخة الاحتياطية ----------
  H.T.item = 'backupx';
  const B = require('../backupx');
  const before = B.counts();
  const runRes = await B.run('ev-admin', 'server', 'Ev!pass1234567890', { format: 'dzbk' });
  ok('النسخة بتتعمل بنجاح', !!(runRes && runRes.ok), JSON.stringify(runRes && { ok: runRes.ok, error: runRes.error, name: runRes.name }));
  const after = B.counts();
  ok('عدد صفوف الجداول ما اتغيرش بعد النسخة', JSON.stringify(before) === JSON.stringify(after), JSON.stringify({ before: Object.keys(before).length, after: Object.keys(after).length }));

  // ---------- ٣) النسخة بتتفتح وبتقرا نفس الجداول (round-trip) ----------
  H.T.item = 'restore-preview';
  const name = runRes && runRes.name;
  const pv = name ? B.previewRestore('ev-admin', name, 'Ev!pass1234567890') : { ok: false, error: 'مفيش اسم نسخة' };
  ok('النسخة بتفتح بكلمة سرها', !!(pv && pv.ok), JSON.stringify({ ok: pv && pv.ok, error: pv && pv.error }));
  const t = (pv && pv.tables) || [];
  ok('النسخة فيها كل جداول القاعدة (مفيش جدول ضايع)', t.length > 100 && t.every((x) => x.backup != null), 'جداول=' + t.length);
  const diffs = t.filter((x) => x.backup != null && x.current != null && x.backup !== x.current && !x.protected);
  ok('أعداد صفوف كل الجداول في النسخة = الحالي', diffs.length === 0, JSON.stringify(diffs.slice(0, 5)));
  const opsRow = t.find((x) => x.table === 'operations');
  ok('النسخة فيها نفس عدد النقلات', !!opsRow && opsRow.backup === db.prepare('SELECT COUNT(*) n FROM operations').get().n, JSON.stringify(opsRow));
  const pvBad = name ? B.previewRestore('ev-admin', name, 'كلمة-سر-غلط') : null;
  ok('النسخة بكلمة سر غلط مش بتتفتح', !!pvBad && pvBad.ok === false, JSON.stringify(pvBad && { ok: pvBad.ok }));

  // ---------- ٤) حذف حساب موظف ----------
  H.T.item = 'account-delete';
  ins('employees', { code: 'EM-DEL', name: 'موظف للحذف', role: 'operations', status: 'نشط' });
  const victim = H.user('ev-del', 'operations', { email: 'del@example.test', phone: '01000000779', employee: 'EM-DEL' });
  const AD = require('../account-delete');
  let delRes = null, delErr = null;
  try { delRes = AD.deleteAccount('employee', 'EM-DEL', { by: 'ev-admin', reason: 'طلب صاحب الحساب' }); } catch (e) { delErr = e.message; }
  ok('حذف حساب الموظف بينفّذ من غير ما يرمي', !delErr, String(delErr));
  const v = db.prepare('SELECT username, email, phone, active, anonymized_at FROM users WHERE id=?').get(victim);
  ok('الحساب بعد الحذف: الإيميل والتليفون اتمسحوا', v && v.email === null && v.phone === null, JSON.stringify(v));
  ok('الحساب اتعطّل أو اتعلم عليه anonymized_at', v && (v.active === 0 || v.anonymized_at != null), JSON.stringify({ active: v && v.active, anon: v && v.anonymized_at }));

  H.done('المسارات اللي بيلفّوا على الجداول');
})().catch((e) => { console.log('CRASH ' + ((e && e.stack) || e)); process.exit(2); });
