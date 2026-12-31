'use strict';
// PROJ-STALL-ALERT — تنبيه فوري لأي بند في لوحة الموقف وقف أو موعده فات.
//   قبل: dash_items فيه status («موقوف على طرف خارجي» / «موقوف على قرار محمد») وdue_date، ومفيش أي تنبيه في الشجرة.
//   بعد: (١) تغيير الحالة لـ«موقوف …» من شاشة اللوحة → تنبيه فوري. (٢) فحص يومي للمواعيد اللي فاتت.
//   (٣) مفيش تكرار — مفتاح (code, reason, bucket). (٤) الفشل مش بيتبلع: sent_at فاضي + المحاولة بتتكرر.
//   node test/proj-stall-alert.test.js
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('proj-stall-');
const D = require('../db');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };

// notify مزيّف: بنشوف مين اتبعتله وإيه
const nPath = require.resolve('../notify');
const sent = [];
let notifyThrows = false, recipientIds = [11, 22];
require.cache[nPath] = { id: nPath, filename: nPath, loaded: true, exports: {
  staffExact: () => recipientIds,
  notify: (ids, o) => { if (notifyThrows) throw new Error('push down'); sent.push({ ids, o }); return true; },
  safe: (f) => { try { return f(); } catch (e) { return null; } },
} };

const DS = require('../dashstall');
const ins = D.db.prepare("INSERT OR REPLACE INTO dash_items(code,title,section,status,owner,due_date,last_update,created_at,updated_at,is_external,legacy_no_review) VALUES(?,?,?,?,?,?,?,'2026-11-01T00:00:00Z','2026-11-01T00:00:00Z',0,1)");
ins.run('PS-1', 'بند واقف', 'قسم', 'شغال', 'وكيل التطبيق', '', '2026-12-01');
ins.run('PS-2', 'بند موعده فات', 'قسم', 'شغال', 'وكيل التطبيق', '2026-12-01', '2026-12-20');
ins.run('PS-3', 'بند خلص وموعده فات', 'قسم', 'خلص', 'وكيل التطبيق', '2026-12-01', '2026-12-20');
ins.run('PS-4', 'بند موعده جاي', 'قسم', 'شغال', 'وكيل التطبيق', '2027-01-10', '2026-12-20');
ins.run('PS-5', 'بند بلا موعد', 'قسم', 'شغال', 'وكيل التطبيق', '', '2026-12-20');
D.wipeTable('dash_stall_alerts', { reason: 'تيست PROJ-STALL-ALERT' });

// ١) تحويل الحالة لوقف = تنبيه فوري
const before = { code: 'PS-1', title: 'بند واقف', status: 'شغال' }, after = { code: 'PS-1', title: 'بند واقف', status: 'موقوف على قرار محمد' };
let r = DS.onStatusChange(before, after, 'ops1');
ok('تحويل الحالة لوقف: تنبيه اتبعت', r && r.ok === true && r.to === 2 && sent.length === 1, JSON.stringify(r));
ok('التنبيه رايح للإدارة والعمليات بالكود والحالة', sent.length === 1 && /PS-1/.test(sent[0].o.title) && /موقوف على قرار محمد/.test(sent[0].o.body) && /ops1/.test(sent[0].o.body));
ok('التنبيه متسجل sent_at في القاعدة', !!(D.db.prepare("SELECT sent_at FROM dash_stall_alerts WHERE code='PS-1' AND reason='stall'").get() || {}).sent_at);

// ٢) مفيش تكرار على نفس الحالة
r = DS.onStatusChange(before, after, 'ops1');
ok('نفس التحويل تاني: مفيش تنبيه مكرر', r && r.already === true && sent.length === 1, JSON.stringify(r));

// ٣) تغيير مش وقف = مفيش تنبيه
ok('تحويل لـ«شغال»: مفيش تنبيه', DS.onStatusChange({ code: 'PS-1', status: 'موقوف على قرار محمد' }, { code: 'PS-1', status: 'شغال' }, 'ops1') === null);
ok('تحويل لـ«خلص»: مفيش تنبيه', DS.onStatusChange(before, { code: 'PS-1', title: 'بند واقف', status: 'خلص' }, 'ops1') === null);

// ٤) نوع وقف تاني = تنبيه جديد (طرف خارجي ← قرار محمد)
r = DS.onStatusChange({ code: 'PS-1', title: 'بند واقف', status: 'موقوف على قرار محمد' }, { code: 'PS-1', title: 'بند واقف', status: 'موقوف على طرف خارجي' }, 'ops1');
ok('نوع وقف مختلف (السبب اتغيّر): تنبيه جديد', r && r.ok === true && r.already !== true && sent.length === 2, JSON.stringify(r));
r = DS.onStatusChange({ code: 'PS-1', title: 'بند واقف', status: 'موقوف على طرف خارجي' }, { code: 'PS-1', title: 'بند واقف', status: 'موقوف على طرف خارجي' }, 'ops1');
ok('نفس حالة الوقف تاني (تعديل دليل): مفيش تنبيه مكرر', r === null && sent.length === 2, JSON.stringify(r));

// ٥) فحص المواعيد: اللي فات بس واللي مش «خلص»
sent.length = 0;
let scan = DS.dueScan('2026-12-25');
ok('فحص المواعيد: بند واحد مستحق (PS-2)', scan.ok === true && scan.rows.length === 1 && scan.rows[0].code === 'PS-2', JSON.stringify(scan));
ok('الموعد الفايت محسوب بالأيام', scan.rows[0].days === 24, String(scan.rows[0].days));
ok('«خلص» مستبعد حتى لو موعده فات', !scan.rows.some((x) => x.code === 'PS-3'));
ok('الموعد الجاي مستبعد', !scan.rows.some((x) => x.code === 'PS-4'));
ok('البند بلا موعد مستبعد', !scan.rows.some((x) => x.code === 'PS-5'));
ok('تنبيه الموعد اتبعت مرة واحدة', sent.length === 1 && /PS-2/.test(sent[0].o.title));
scan = DS.dueScan('2026-12-25');
ok('نفس اليوم تاني: مفيش تكرار', scan.rows.length === 1 && scan.rows[0].already === true && sent.length === 1, JSON.stringify(scan.rows[0]));

// ٦) فشل الإرسال مش بيتبلع، وبيتحاول تاني
notifyThrows = true;
const r6 = DS.onStatusChange({ code: 'PS-5', title: 'بند بلا موعد', status: 'شغال' }, { code: 'PS-5', title: 'بند بلا موعد', status: 'موقوف على طرف خارجي' }, 'ops2');
ok('فشل الإرسال: بيرجع فشل صريح مش نجاح', r6 && r6.ok === false && /push down/.test(r6.error || ''), JSON.stringify(r6));
const row6 = D.db.prepare("SELECT sent_at,last_error FROM dash_stall_alerts WHERE code='PS-5' AND reason='stall'").get() || {};
ok('فشل الإرسال: الصف متسجل sent_at فاضي + سبب', row6.sent_at === null && /push down/.test(row6.last_error || ''), JSON.stringify(row6));
notifyThrows = false;
sent.length = 0;
scan = DS.dueScan('2026-12-25');
const retried = D.db.prepare("SELECT sent_at FROM dash_stall_alerts WHERE code='PS-5' AND reason='stall'").get() || {};
ok('الفحص اليومي بيعيد المحاولة للمعلّق', !!retried.sent_at && sent.some((x) => /PS-5/.test(x.o.title)), JSON.stringify(retried));

// ٧) مفيش مستخدمين للتنبيه = فشل مسجّل، مش نجاح
recipientIds = [];
const r7 = DS.onStatusChange({ code: 'PS-4', title: 'بند موعده جاي', status: 'شغال' }, { code: 'PS-4', title: 'بند موعده جاي', status: 'موقوف على طرف خارجي' }, 'ops3');
ok('مفيش مستلمين: فشل صريح ومسجّل', r7 && r7.ok === false && /مفيش مستخدمين/.test(r7.error || ''), JSON.stringify(r7));

// ٨) التوصيل في الكود: الشاشة بتنادي التنبيه، والفحص اليومي متوصل
const fs = require('node:fs');
const dashSrc = fs.readFileSync(require.resolve('../dash'), 'utf8'), nightSrc = fs.readFileSync(require.resolve('../nightly'), 'utf8');
ok('dash.js: تعديل الشاشة بينادي onStatusChange', /require\('\.\/dashstall'\)\.onStatusChange/.test(dashSrc));
ok('dash.js: تحذير صريح للشاشة لو التنبيه ماوصلش', /alert_warning/.test(dashSrc));
ok('nightly.js: الفحص اليومي بينادي dueScan', /require\('\.\/dashstall'\)\.dueScan/.test(nightSrc));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
