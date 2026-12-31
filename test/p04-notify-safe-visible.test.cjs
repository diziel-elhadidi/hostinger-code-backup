'use strict';
// NOTIFY-SAFE-VISIBLE — الفشل جوه `notify.safe` كان بيتبلع صامت (٣ حوادث: ?as= · إشعار الموافقة · التقييم السالب).
//   المطلوب: (١) الفشل مايوقفش الإرسال اللي بعده، (٢) الفشل يتسجل في الجدول + عدّاد، (٣) الرقم يبان في /health.
const assert = require('assert');
const H = require('./_evharness').boot('notify-safe-visible');
const D = H.D;
let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); } };

(async () => {
  const NT = require('../notify');
  const NF = require('../notifyfail');
  NF.ensure();

  const before = (D.db.prepare('SELECT COUNT(*) c FROM notify_failures').get() || {}).c || 0;
  const memBefore = (NT.safeStats ? NT.safeStats().total : 0);

  // (١) إشعار بيرمي: مايرميش للخارج، وبيرجّع 0
  let threw = false, r1 = null;
  try { r1 = NT.safe(() => { throw new Error('boom-test'); }, { module: 'test.boom' }); } catch (e) { threw = true; }
  ok('١) الفشل مابيطلعش للخارج', threw === false, threw ? 'رمى' : 'اتبلع');
  ok('٢) بيرجّع ٠ بدل استثناء', r1 === 0, String(r1));

  // (٢) الإرسال اللي بعده بيكمّل عادي
  const r2 = NT.safe(() => 42, { module: 'test.ok' });
  ok('٣) الإرسال التاني بيكمّل', r2 === 42, String(r2));

  // (٣) الفشل اتسجل في الجدول
  const after = (D.db.prepare('SELECT COUNT(*) c FROM notify_failures').get() || {}).c || 0;
  ok('٤) الفشل اتسجل صف في notify_failures', after === before + 1, before + ' ⇒ ' + after);
  const lastRow = D.db.prepare("SELECT module, error FROM notify_failures ORDER BY at DESC LIMIT 1").get() || {};
  ok('٥) الصف فيه الموديول والخطأ', String(lastRow.module) === 'test.boom' && /boom-test/.test(String(lastRow.error)), JSON.stringify(lastRow).slice(0, 80));

  // (٤) العدّاد في الميموري زاد
  const mem = NT.safeStats ? NT.safeStats() : null;
  ok('٦) عدّاد العملية زاد', !!mem && mem.total === memBefore + 1 && mem.by_module['test.boom'] >= 1, mem ? JSON.stringify(mem.by_module) : 'مفيش safeStats');

  // (٥) الرقم بيبان في /health
  const health = require('../health');
  let body = null;
  const ctx = {
    req: { method: 'GET', headers: { cookie: '' } },
    url: new URL('http://x/health?fresh=1'),
    staffOf: () => false, adminOf: () => false,
    send: (res, code, b) => { body = b; return true; },
    res: { setHeader() { }, end() { }, writeHead() { } }
  };
  try { health.serve(ctx); } catch (e) { body = { error: String(e && e.message) }; }
  const nf = body && body.notify_failures;
  ok('٧) /health فيه notify_failures', !!nf && typeof nf.total === 'number', nf ? JSON.stringify({ total: nf.total, last_24h: nf.last_24h }).slice(0, 80) : 'مفيش');
  ok('٨) /health فيه عدّاد العملية', !!nf && !!nf.process && typeof nf.process.total === 'number', nf && nf.process ? String(nf.process.total) : 'مفيش');
  ok('٩) فيه سبب ظاهر لما فيه فشل', !!body && Array.isArray(body.reasons) && body.reasons.some((x) => String(x).startsWith('notify_failures_24h:')), (body && body.reasons || []).join('|').slice(0, 80));

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass: pass });
})().catch((e) => { console.error('ERR', e && e.stack ? e.stack.split('\n')[0] : e); process.exit(1); });
