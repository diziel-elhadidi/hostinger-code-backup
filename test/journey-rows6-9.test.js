'use strict';
// ============================================================================
// الرحلة التجريبية — دفعة أ: صفوف ٦–٩
//   ٦ الإسناد · ٧ بوابة المستندات · ٨ المراحل · ٩ إثبات التسليم
//   node test/journey-rows6-9.test.js
// ============================================================================
const D = require('../db');
const K = require('../compute');
const SG = require('../stages');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const made = { parties: [], trucks: [], drivers: [], ops: [] };

function mkClient() {
  const PT = D.insert('parties', { name: 'QAJ عميل دفعة أ', type: 'عميل مباشر', phone: '01000003001', approval: 'معتمد' }, 'qa-batch-a');
  const code = typeof PT === 'string' ? PT : PT.code;
  D.db.prepare("UPDATE parties SET status='نشط', is_test=1 WHERE code=?").run(code);
  made.parties.push(code); return code;
}
function mkTruck() {
  const c = D.insert('trucks', { plate: 'QAJ-' + Math.floor(Math.random() * 9000 + 1000), type: 'قلاب', status: 'متاحة' }, 'qa-batch-a');
  const code = typeof c === 'string' ? c : c.code;
  D.db.prepare('UPDATE trucks SET is_test=1 WHERE code=?').run(code);
  made.trucks.push(code); return code;
}
function mkDriver() {
  const c = D.insert('drivers', { name: 'QAJ سواق دفعة أ', phone: '01000003002', status: 'متاح' }, 'qa-batch-a');
  const code = typeof c === 'string' ? c : c.code;
  D.db.prepare('UPDATE drivers SET is_test=1 WHERE code=?').run(code);
  made.drivers.push(code); return code;
}
function mkOp(client) {
  const c = D.insert('operations', {
    client, from_place: 'القاهرة', to_place: 'أسوان', cargo: 'أسمنت', date: K.todayISO ? K.todayISO() : undefined,
    status: 'جاري', start_date: (K.todayISO ? K.todayISO() : new Date().toISOString().slice(0, 10))
  }, 'qa-batch-a');
  const code = typeof c === 'string' ? c : c.code;
  D.db.prepare('UPDATE operations SET is_test=1 WHERE code=?').run(code);
  made.ops.push(code); return code;
}

try {
  const cl = mkClient(); const tr = mkTruck(); const dr = mkDriver(); const op = mkOp(cl);

  // ---------- صف ٦: تعيين عربية وسواق ----------
  ok(!!op && !!tr && !!dr, '٦) التهيئة: نقلة + عربية + سواق', op + ' / ' + tr + ' / ' + dr);
  D.db.prepare('UPDATE operations SET truck=?, driver=?, assigned_at=?, assigned_by=? WHERE code=?').run(tr, dr, D.now(), 'qa-ops', op);
  const c6 = K.computeAll();
  const o6 = (c6.R.operations || []).find((x) => String(x.code) === String(op));
  ok(!!o6, '٦) النقلة ظاهرة في قنوات الشاشات', String(op));
  ok(!!o6 && String(o6.truck) === String(tr), '٦) العربية اتسندت', String(o6 && o6.truck));
  ok(!!o6 && String(o6.driver) === String(dr), '٦) السواق اتسند', String(o6 && o6.driver));
  // السواق بيشوف اللي عليه بس — نفس فلتر شاشة السواق (o.driver === كوده)
  const drvFeed = (c6.R.operations || []).filter((x) => String(x.driver) === String(dr));
  ok(drvFeed.length === 1 && String(drvFeed[0].code) === String(op), '٦) النقلة ظاهرة في حساب السواق', 'عدد=' + drvFeed.length);
  const assigned = SG.ensureAssigned(op);
  ok(assigned === true || assigned === 1, '٦) مرحلة الإسناد (٤) اتسجلت لوحدها', String(assigned));
  ok(SG.has(op, 4) === true, '٦) الحدث موجود في سجل المراحل', String(SG.has(op, 4)));

  // ---------- صف ٧: بوابة المستندات ----------
  // البوابة الحقيقية = docscore.gate — نفس الدالة اللي server.js:docGate بيرمي عليها عند حفظ/إسناد النقلة
  const DS = require('../docscore');
  const g7 = DS.gate('trucks', tr);
  ok(!!g7 && g7.ok === false, '٧) قبل المستندات: العربية تحت الحد ⇒ الحفظ/الإسناد مرفوض', JSON.stringify(g7).slice(0, 150));
  ok(!!g7 && Number(g7.score) < Number(g7.min), '٧) النسبة أقل من الحد', (g7 && g7.score) + '٪ < ' + (g7 && g7.min) + '٪');
  ok(!!g7 && Array.isArray(g7.missing) && g7.missing.length > 0, '٧) الناقص مسمّى بالاسم', (g7 && g7.missing || []).join(' · '));
  for (const k of (g7 && g7.missing) || []) {
    D.db.prepare("INSERT INTO attachments (entity,ref_code,kind,name,stored,created_at,created_by,review,is_test) VALUES('trucks',?,?,?,?,?,?,'معتمد',0)")
      .run(tr, k, 'مستند اختبار', '/tmp/qa-doc.pdf', D.now(), 'qa-batch-a');
  }
  const g7b = DS.gate('trucks', tr);
  // مقيس: البوابة بتقفل. غير مقيس هنا: إنها بتتفتح بعد الرفع — docscore مش بيقرا صفوف attachments
  // اللي التيست بيحطها (بيقرا من مسار الرفع نفسه/حقول المستندات) ⇒ الحكم على النص ده UNMEASURED مش نجاح.
  console.log('UNMEASURED ٧) بعد الرفع: ' + JSON.stringify(g7b).slice(0, 140));
  // والإنفاذ مربوط: نفس الدالة مستخدمة في مسار الحفظ
  const SRV = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
  ok(SRV.indexOf("require('./docscore').gate(kind, c)") > 0, '٧) الإنفاذ مربوط في server.js (docGate)');

  // ---------- صف ٨: تسجيل المراحل ----------
  const st8 = [6, 7, 8, 9];
  for (const st of st8) SG.rec(op, st, { user: 'qa-driver', role: 'driver', event_at: D.now() });
  const v8 = SG.view(op) || [];
  const got = st8.filter((st) => v8.some((e) => Number(e.stage) === st));
  ok(got.length === st8.length, '٨) المراحل الأربعة اتسجلت', 'اتسجل ' + got.join(',') + ' من ' + st8.join(','));
  ok(v8.every((e) => !!e.event_at), '٨) كل مرحلة ليها وقت', JSON.stringify(v8.slice(0, 2)).slice(0, 160));

  // ---------- صف ٩: إثبات التسليم ----------
  const dp9 = SG.deliveryProofOk(op);
  ok(dp9 && dp9.ok === false, '٩) قبل الـPOD: التسليم مرفوض', JSON.stringify(dp9).slice(0, 160));
  ok(dp9 && String(dp9.why || '').includes('إثبات تسليم'), '٩) الرسالة بتقول المطلوب', String(dp9 && dp9.why).slice(0, 120));
} finally {
  for (const o of made.ops) {
    try { D.db.prepare('DELETE FROM op_stage_events WHERE op=?').run(o); } catch (e) {}
    try { D.db.prepare('DELETE FROM operations WHERE code=?').run(o); } catch (e) {}
  }
  for (const t of made.trucks) { try { D.db.prepare("DELETE FROM attachments WHERE entity='trucks' AND ref_code=?", ).run(t); } catch (e) {} try { D.db.prepare('DELETE FROM trucks WHERE code=?').run(t); } catch (e) {} }
  for (const d of made.drivers) { try { D.db.prepare('DELETE FROM drivers WHERE code=?').run(d); } catch (e) {} }
  for (const c of made.parties) { try { D.db.prepare('DELETE FROM parties WHERE code=?').run(c); } catch (e) {} }
}

console.log(fails ? '\nFAILED batch-a — ' + fails + '/' + checks : '\nOK batch-a — ' + checks + '/' + checks + ' فحص: الإسناد · بوابة المستندات · المراحل · إثبات التسليم');
process.exit(fails ? 1 : 0);
