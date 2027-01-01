'use strict';
// ============================================================================
// UJ-CLIENT-15 (راوت) — إلغاء الطلب من بوابة العميل **بيعمل الفعل**.
//   الراوت: POST portal/requests/:code/cancel  (portal.js:3397)
//   التيست بيزرع طرف وطلب حقيقيين، بيدوس الإلغاء، وبعدين بيقرا قاعدة البيانات:
//   الحالة · صف offers · الـaudit · الإشعارات.
//   node test/UJ-CLIENT-15-route.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-client-15-route-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, guard: (f) => f() } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const P = require(path.join(ROOT, 'portal'));

const CLIENT = 'CL-CANCEL-15';
const at = (minAgo) => new Date(Date.now() - minAgo * 60000).toISOString().replace(/\.\d+Z$/, 'Z');

D.db.prepare('INSERT OR REPLACE INTO parties(code,name,type,phone,approval,created_at,status,is_test) VALUES(?,?,?,?,?,?,?,?)')
  .run(CLIENT, 'عميل إلغاء', 'عميل مباشر', '01000000015', 'مقبول', at(0), 'نشط', 1);

// حساب عميل حقيقي — الراوتر بيبني الكونتكست من users.party مش من الـmock
const UNAME = 'qa-client-15';
try {
  D.db.prepare('INSERT OR REPLACE INTO users(username,salt,hash,role,party,active,created_at,is_test) VALUES(?,?,?,?,?,?,?,1)')
    .run(UNAME, 's', 'h', 'portal', CLIENT, 1, at(0));
} catch (e) { console.log('user setup: ' + e.message); }
// قراءة صف الاختبار لازم تكون جوه withTest — فلتر db.js بيخفي is_test=1
const USER = D.withTest(() => D.db.prepare('SELECT * FROM users WHERE username=?').get(UNAME));
ok(!!USER, 'حساب العميل اتزرع', UNAME);

function mkOffer(code, { minAgo = 0, status = 'قيد التسعير' } = {}) {
  D.db.prepare('INSERT INTO offers(code,client,status,created_at,from_place,to_place,date,is_test) VALUES(?,?,?,?,?,?,?,?)')
    .run(code, CLIENT, status, at(minAgo), 'القاهرة', 'الإسكندرية', at(0).slice(0, 10), 1);
  try { if (typeof D.bump === 'function') D.bump(); } catch (e) { }   // الكاش بيقرا من غير bump مايشوفش الصف الجديد
  return code;
}

// الراوتر: كونتكست وهمي — نفس شكل اللي server.js بيبعته
function cancel(code, body) {
  const out = { status: 0, sent: null, err: null };
  return Promise.resolve()
    .then(() => D.withTest(() => P.route({
      req: { headers: { 'content-length': '10' } }, res: {},
      url: '/portal/requests/' + code + '/cancel', p: ['portal', 'requests', code, 'cancel'], method: 'POST',
      u: USER,
      readBody: async () => body || {},
      send: (res, st, obj) => { out.status = st; out.sent = obj; return true; },
      bad: (m) => { const e = new Error(m); e.status = 400; return e; },
      nf: (m) => { const e = new Error(m || 'غير موجود'); e.status = 404; return e; },
      forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
    })))
    .then((handled) => { out.handled = handled; return out; })
    .catch((e) => { out.err = e; out.status = e.status || 500; out.stack = e.stack; return out; });
}

const dbStatus = (code) => D.withTest(() => (D.db.prepare('SELECT status FROM offers WHERE code=?').get(code) || {}).status);
const audits = (code) => D.withTest(() => D.db.prepare("SELECT * FROM audit WHERE entity='offers' AND code=?").all(code));
const notifs = () => { try { return D.withTest(() => D.db.prepare('SELECT * FROM notifications').all().length); } catch (e) { return -1; } };

(async () => {
  // ١) طلب جديد خلال فترة السماح ⇒ بيتلغي فعلًا
  const fresh = mkOffer('QA-CAN-1', { minAgo: 1 });
  const n0 = notifs();
  const r1 = await cancel(fresh, { reason: 'غيّرت رأيي' });
  ok(r1.status === 200 && r1.sent && r1.sent.ok === true, 'الراوت رجّع 200 ok', JSON.stringify(r1.sent || r1.err && r1.err.message));
  if (!(r1.status === 200)) console.log('STACK ' + String(r1.stack || '').split('\n').slice(0, 6).join(' | '));
  ok(dbStatus(fresh) === 'ملغي', 'صف offers اتغيّر لـ«ملغي» في قاعدة البيانات', dbStatus(fresh));
  ok(audits(fresh).length >= 1, 'الـaudit فيه صف للطلب', audits(fresh).length);
  ok(notifs() > n0, 'إشعارات اتولّدت للتشغيل/الإدارة', notifs() - n0);

  // ٢) بعد الاتفاق ⇒ مش بيتلغي، ويرجّع cancel_requested
  const agreed = mkOffer('QA-CAN-2', { minAgo: 1, status: 'تم الاتفاق' });
  D.db.prepare('INSERT INTO supplier_quotes(code,offer,supplier,status,replied_at) VALUES(?,?,?,?,?)')
    .run('QA-SQ-' + agreed, agreed, 'CR-QA-1', require(path.join(ROOT, 'terms')).T.QUOTE_ACCEPTED, at(0));
  const r2 = await cancel(agreed, { reason: 'مش محتاج' });
  ok(r2.status === 409 && r2.sent && r2.sent.cancel_requested === true, 'بعد الاتفاق: 409 + cancel_requested', JSON.stringify(r2.sent || r2.err && r2.err.message));
  ok(dbStatus(agreed) !== 'ملغي', 'الطلب المتفق عليه ماتلغاش', dbStatus(agreed));

  // ٣) بعد فترة السماح ⇒ 409 تحويل للواتساب، والطلب مايتلغيش
  const old = mkOffer('QA-CAN-3', { minAgo: 11 });
  const r3 = await cancel(old, { reason: 'متأخر' });
  ok(r3.status === 409 && dbStatus(old) !== 'ملغي', 'بعد ١٠ دقايق: 409 والطلب زي ما هو', JSON.stringify(r3.sent || r3.err && r3.err.message));

  // ٤) طلب مقفول ⇒ مايتلغيش تاني
  const closed = mkOffer('QA-CAN-4', { minAgo: 1, status: 'ملغي' });
  const r4 = await cancel(closed, { reason: 'تاني' });
  ok((r4.status === 400 || r4.status === 404) && dbStatus(closed) === 'ملغي', 'المقفول مايتلغيش تاني (' + r4.status + ')', JSON.stringify(r4.sent || r4.err && r4.err.message));

  console.log('\nPASS ' + pass + (fail ? ' · FAIL ' + fail : ''));
  process.exit(fail ? 1 : 0);
})();
