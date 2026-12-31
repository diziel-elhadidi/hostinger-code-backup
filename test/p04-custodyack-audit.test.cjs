'use strict';
// P04 · CUSTODYACK-SWALLOWED-AUDIT — إقرار الحيازة/الدفع كان بيتسجل من غير أثر في السجل،
// لأن التدقيق كان في try/catch بيسكت بعد ما الصف اتكتب.
// المطلوب إثباته على الكود الحقيقي: فشل التدقيق ⇒ الإقرار مايتسجلش خالص (المعاملة بترجع)،
// والفشل نفسه بيتسجل في auditfail. ولما التدقيق ينجح ⇒ الصف بيتكتب والأثر بيتسجل.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04custodyack');
  const D = s.D;
  const CA = require('../custodyack');
  const now = new Date().toISOString();
  CA.ensure();   // الأعمدة custody_* بتتضاف عند أول استخدام
  D.db.prepare("INSERT INTO operations(code,status,has_custody,created_at,updated_at) VALUES('OP-CA','جاري التنفيذ','نعم',?,?)").run(now, now);

  const ackVal = JSON.stringify({ at: now, by: 'عميل', text: 'v1' });
  const readAck = () => (D.db.prepare("SELECT custody_client_ack FROM operations WHERE code='OP-CA'").get() || {}).custody_client_ack;

  // (١) التدقيق بيفشل ⇒ الإقرار مايتكتبش
  const realAudit = D.audit;
  let threw = null;
  try { D.audit = () => { throw new Error('audit down'); }; } catch (e) {}
  try { CA.save({ code: 'OP-CA' }, { custody_client_ack: ackVal }, 'custody_client_ack', { test: 1 }, { username: 'admin' }, '127.0.0.1'); }
  catch (e) { threw = e; }
  D.audit = realAudit;
  const afterFail = readAck();
  console.log('  (تدقيق فاشل: threw=' + (threw ? String(threw.message).slice(0, 40) : 'لا') + ' · الصف=' + JSON.stringify(afterFail) + ')');
  ok(!!threw, 'فشل التدقيق بيرتفع للكالي (مش بيتبلع)', threw ? String(threw.message).slice(0, 60) : 'مفيش خطأ');
  ok(afterFail == null, 'الإقرار مااتسجلش على النقلة لما التدقيق فشل (المعاملة رجعت)', JSON.stringify(afterFail));

  // فشل التدقيق بيتسجل في audit-fallback.log (auditfail.js) — مش في جدول
  const AF = require('../auditfail');
  const afTxt = (() => { try { return require('node:fs').readFileSync(AF.file(), 'utf8'); } catch (e) { return ''; } })();
  const afHit = afTxt.split('\n').filter(l => l.includes('custody_client_ack')).length;
  console.log('  (audit-fallback lines=' + afHit + ' · ' + AF.file() + ')');
  ok(afHit > 0, 'فشل التدقيق نفسه اتسجل في audit-fallback.log (مفيش صمت)', 'lines=' + afHit);

  // (٢) التدقيق سليم ⇒ الإقرار بيتكتب + أثر في السجل
  CA.save({ code: 'OP-CA' }, { custody_client_ack: ackVal }, 'custody_client_ack', { test: 2 }, { username: 'admin' }, '127.0.0.1');
  const afterOk = readAck();
  ok(!!afterOk && String(afterOk).includes('v1'), 'الإقرار بيتسجل لما التدقيق ينجح', String(afterOk).slice(0, 60));
  const logged = (() => { try { return D.db.prepare("SELECT COUNT(*) AS n FROM action_log WHERE action LIKE '%custody_client_ack%'").get().n; } catch (e) { return -1; } })();
  console.log('  (action_log rows=' + logged + ')');
  ok(logged > 0, 'الأثر موجود في السجل', 'rows=' + logged);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-custodyack — ' + pass + ' ناجح، ' + fail + ' فاشل');
  if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
