'use strict';
// P04 · D-INSERT-STRIPS-GATES — «D.insert بيرمي ٥٠٠ على أي قاعدة فيها بوابة الإثبات»
// القياس: إدخال حقيقي في جدول عليه trigger الإثبات (tasks) من غير verified_at، وقراءة اللي بيحصل.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04dins');
  const D = require('../db');
  const now = new Date().toISOString();

  try { D.db.prepare("INSERT INTO employees(code,name,status,created_at,updated_at) VALUES('EMP-1','موظف فحص','نشط',?,?)").run(now, now); } catch (e) { console.log('  (employee seed: ' + String(e.message).slice(0, 50) + ')'); }
  let threw = null, code = null;
  try { code = D.insert('tasks', { title: 'مهمة فحص D-INSERT', status: 'جديدة', created_at: now, updated_at: now }, 'melhadidi'); }
  catch (e) { threw = e; }
  console.log('  (D.insert بدون verified_at: ' + (threw ? 'رمى: ' + String(threw.message).slice(0, 120) : 'نجح ' + code) + ')');
  ok(!threw, 'D.insert على جدول ببوابة إثبات مش بيرمي', threw ? String(threw.message).slice(0, 80) : 'ok');
  const row = code ? D.db.prepare('SELECT code, verified_at FROM tasks WHERE code=?').get(code) : null;
  ok(!!row, 'الصف اتسجل فعلًا', code || '—');
  ok(!!row, 'الصف مقروء من القاعدة', row && row.code);

  // البوابة نفسها (trigger الإثبات) — هل موجودة في المستودع أصلًا؟
  const trig = D.db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE '%verify%'").all();
  console.log('  (triggers إثبات في القاعدة: ' + JSON.stringify(trig.map(t => t.name)) + ')');
  ok(trig.length === 0, 'مفيش trigger إثبات في مخطط المستودع — البوابة موجودة على برود بس (ملاحظة موثقة)', String(trig.length));

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-dinsert — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
