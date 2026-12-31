// DEF-128 — «catch في docgate بيفتح البوابة» (DOCSGATE-CATCH-OPENS-GATE).
// القاعدة: لو حساب توثيق العربية/السواق وقع، البوابة **بتقفل** الإسناد وتتسجل — مش تفتحه بصمت.
// الفحص بيمشي على الكود الحقيقي: docscore.gateStrict + ربط server.js (docGate ⇒ gateStrict).
const H = require('./_evharness').boot('def128');
const fs = require('node:fs');
const path = require('node:path');
const D = H.D;
const DS = require('../docscore');

(async () => {
  let pass = 0, fail = 0;
  const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };

  // ١) خطأ في الحساب ⇒ رمي DOCGATE_ERROR (مقفول)، مش رجوع بصمت
  let err = null;
  try { DS.gateStrict('trucks', 'TR-D128', () => { throw new Error('boom-128'); }); } catch (e) { err = e; }
  ok('حساب التوثيق لما يقع ⇒ رمي خطأ (مش فتح البوابة)', !!err, err && String(err.message).slice(0, 120));
  ok('كود الرفض DOCGATE_ERROR وحالته ٤٠٠', !!err && err.code === 'DOCGATE_ERROR' && err.status === 400, err && { code: err.code, status: err.status });
  ok('الرسالة بتقول إن الإسناد متوقف لحد ما المشكلة تتصلح', !!err && /الإسناد متوقف/.test(String(err.message)), err && String(err.message).slice(0, 140));

  // ٢) الخطأ بيتسجل في التدقيق (مش صمت)
  const aud = D.db.prepare("SELECT * FROM audit WHERE action='docgate_error' AND code='TR-D128' ORDER BY at DESC").get();
  ok('الخطأ اتسجل في التدقيق docgate_error', !!aud, aud && { action: aud.action, entity: aud.entity });

  // ٣) ربط السيرفر: docGate بيستخدم gateStrict (مش gate في try/catch فاضي)
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const i = src.indexOf('function docGate(');
  const body = i >= 0 ? src.slice(i, i + 700) : '';
  ok('server.js: docGate بينادي docscore.gateStrict', /require\('\.\/docscore'\)\.gateStrict\(/.test(body), body.slice(0, 160));
  ok('server.js: مفيش catch فاضي حوالين نداء البوابة', !/catch\s*\([^)]*\)\s*\{\s*\}/.test(body), body.slice(0, 200));

  // ٤) البوابة لسه بتقفل العربية تحت الحد (السلوك العادي شغال)
  const g = DS.gate('trucks', 'TR-NO-DOCS-128');
  ok('عربية بلا مستندات ⇒ البوابة مقفولة (ok=false)', !!g && g.ok === false, g && { ok: g.ok, score: g.score, min: g.min });

  // ٥) على المسار الحقيقي: بوابة التوثيق لما تفشل ⇒ العملية تترفض ٤٠٠ (مش ٢٠٠ وتفتح)
  H.ins('operations', { code: 'OP-D128', client: 'PT-D128', truck: 'TR-D128', driver: 'DRV-D128', status: 'جاري التنفيذ', date: new Date().toISOString().slice(0, 10) });
  const adm = H.user('adm_d128', 'admin');
  const ck = H.sess(adm);
  const orig = DS.gateStrict;
  DS.gateStrict = () => { const e = new Error('تعذر حساب توثيق العربية TR-D128 — الإسناد متوقف لحد ما المشكلة تتصلح.'); e.status = 400; e.code = 'DOCGATE_ERROR'; throw e; };
  let route = null;
  try { route = await H.call('PUT', '/api/operations/OP-D128', { cookie: ck, body: { status: 'في الطريق' } }); } finally { DS.gateStrict = orig; }
  let rb = {}; try { rb = JSON.parse(route.body); } catch (e) {}
  ok('فشل بوابة التوثيق على مسار التعديل ⇒ ٤٠٠ مش ٢٠٠', route && route.status === 400, route && { status: route.status, body: String(route.body).slice(0, 160) });
  ok('الرد بيقول إن الإسناد متوقف (مفيش فتح صامت)', /الإسناد متوقف/.test(String(rb.error || '')), rb.error);
  const st = D.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-D128');
  ok('حالة النقلة مااتغيرتش بعد الرفض', st && st.status === 'جاري التنفيذ', st);

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
