'use strict';
// COLLECT-SWEEP-NEVER-RAN — مسح التحصيل اليومي بيتشغّل من نداء الإقلاع الحقيقي.
//   العيب (ad6027b0^): hostinger.js بينادي require('./collect').start() من ١٩ ديسمبر، والدالة
//   مكانتش موجودة ⇒ المسح عمره ما اشتغل تلقائيًا، ومفيش أي أثر ليه في التدقيق.
//   الإصلاح: ad6027b0 (collect.start موجودة وبتسجّل collect_sweep_run).
//   التيست بيقيس السلوك من مسار الإقلاع اللي الاستضافة بتشتغله فعلًا (hostinger.js) مش نداء دالة:
//   بعد الإقلاع لازم يكون في سجل تشغيل واحد للمسح في التدقيق.
//   node test/collect-sweep-never-ran.boot.test.cjs
const N = require('./_named')('COLLECT-SWEEP-NEVER-RAN');
const H = require('./_evharness').boot('sweepboot');

// منفذ عشوائي عشان server.listen اللي جوه hostinger.js مايتصادمش مع حاجة شغالة
process.env.PORT = String(30000 + Math.floor(Math.random() * 20000));

let bootErr = null;
try { require('../hostinger'); } catch (e) { bootErr = e; }

let rows = [];
try { rows = H.db.prepare("SELECT action, code, detail FROM audit WHERE action LIKE 'collect_sweep%' ORDER BY id").all(); } catch (e) { rows = []; }
const runs = rows.filter((r) => r.action === 'collect_sweep_run');
N.ok(runs.length === 1,
  'نداء الإقلاع الحقيقي (hostinger.js) بيسجّل تشغيل واحد لمسح التحصيل في التدقيق',
  'صفوف=' + rows.length + ' · تشغيل=' + runs.length + ' · actions=' + JSON.stringify(rows.map((r) => r.action)) + (bootErr ? ' · خطأ الإقلاع=' + bootErr.message : ''));

let detail = null;
try { detail = JSON.parse((runs[0] && runs[0].detail) || '{}'); } catch (e) { detail = null; }
N.ok(!!(detail && typeof detail.mode === 'string' && detail.date),
  'سجل التشغيل فيه تاريخ ووضع قاعدة إيقاف الخدمة (مش سطر فاضي)',
  runs[0] && runs[0].detail);

try { H.server.close(); } catch (e) { }
N.done();
