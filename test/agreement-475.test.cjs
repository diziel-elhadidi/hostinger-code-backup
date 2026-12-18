'use strict';
// test/agreement-475.test.cjs — بند ٤٧٥: كود الموافقة على الاتفاق (إيميل دلوقتي، SMS/واتساب لاحقًا).
// الكود بيتحقق منه فقط — مفيش توقيع نيابة عن حد.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.AG_DIR || path.join(__dirname, '..', '.testdata-ag475');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

// قناة وهمية: بتلتقط الكود بدل ما تبعت إيميل حقيقي (نفس واجهة channels.active())
let sentCode = null, sentTo = null, sendCount = 0, failSend = false;
const chPath = require.resolve('../channels');
require.cache[chPath] = { id: chPath, filename: chPath, loaded: true, exports: {
  CHANNELS: {},
  active: () => ({ id: 'email', enabled: () => true, available: () => true, why: () => 'unknown',
    send: async (u, code) => { sendCount++; if (failSend) throw new Error('smtp_down'); sentCode = code; sentTo = u.email; return true; } }),
} };

const D = require('../db');
const A = require('../agreement');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const user = { id: 7, username: 'elhadidi', email: 'mohamed@diziel.app', role: 'admin' };

(async () => {
  // ---- ١) إصدار ----
  const iss = await A.issue({ ref: 'offer:OF-1001', user, ip: '127.0.0.1' });
  ok(iss.sent === true && iss.channel === 'email', 'الكود اتبعت على الإيميل', JSON.stringify(iss));
  ok(iss.to === 'mo•••@diziel.app', 'الإيميل في الرد مقنّع', iss.to);
  ok(/^\d{6}$/.test(String(sentCode)), 'الكود ٦ أرقام');
  ok(!JSON.stringify(iss).includes(String(sentCode)), 'الكود نفسه مش راجع في الرد');

  // ---- ٢) كود غلط ----
  let bad = null; try { A.verify({ ref: 'offer:OF-1001', user, code: '000000' }); } catch (e) { bad = e; }
  ok(bad && bad.status === 400, 'كود غلط بيترفض', bad && bad.message);

  // ---- ٣) كود صح ----
  const v = A.verify({ ref: 'offer:OF-1001', user, code: sentCode, ip: '127.0.0.1' });
  ok(v.ok === true && v.signed === false, 'الكود الصح بيعدي، ومفيش توقيع (signed:false)', JSON.stringify(v));
  ok(!!v.approved_at, 'الموافقة اتسجلت بوقت');
  const ap = D.db.prepare("SELECT * FROM agreement_approvals WHERE ref='offer:OF-1001'").all();
  ok(ap.length === 1 && ap[0].username === 'elhadidi' && ap[0].channel === 'email', 'الموافقة في جدول agreement_approvals', JSON.stringify(ap[0]));

  // ---- ٤) إعادة استخدام نفس الكود ممنوعة ----
  let replay = null; try { A.verify({ ref: 'offer:OF-1001', user, code: sentCode }); } catch (e) { replay = e; }
  ok(replay && replay.status === 400, 'نفس الكود ما يشتغلش مرتين', replay && replay.message);

  // ---- ٥) الحالة ----
  const st = A.status('offer:OF-1001');
  ok(st.approved === true && st.approval.username === 'elhadidi', 'الحالة بتقول موافقة');

  // ---- ٦) التبريد بين إرسالين ----
  let cool = null; try { await A.issue({ ref: 'offer:OF-1002', user }); await A.issue({ ref: 'offer:OF-1002', user }); } catch (e) { cool = e; }
  ok(cool && cool.status === 429, 'إرسالين ورا بعض = 429 (٣٠ ثانية تبريد)', cool && cool.message);

  // ---- ٧) الانتهاء ----
  const iss3 = await A.issue({ ref: 'offer:OF-1003', user });
  const code3 = sentCode;
  D.db.prepare("UPDATE agreement_codes SET expires=? WHERE ref='offer:OF-1003'").run(Date.now() - 1000);
  let exp = null; try { A.verify({ ref: 'offer:OF-1003', user, code: code3 }); } catch (e) { exp = e; }
  ok(exp && /صلاحيته/.test(exp.message), 'الكود المنتهي بيترفض', exp && exp.message);

  // ---- ٨) فشل الإرسال = فشل واضح، مش موافقة صامتة ----
  failSend = true;
  let se = null; try { await A.issue({ ref: 'offer:OF-1004', user }); } catch (e) { se = e; }
  ok(se && se.status === 503, 'فشل الإرسال بيرجع 503', se && se.message);
  failSend = false;
  ok(sendCount >= 3, 'الإرسال اتنادى ' + sendCount + ' مرات');

  // ---- ٩) مرجع غلط ----
  let rf = null; try { await A.issue({ ref: 'x y z!!', user }); } catch (e) { rf = e; }
  ok(rf && rf.status === 400, 'مرجع غير صالح بيترفض');

  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
