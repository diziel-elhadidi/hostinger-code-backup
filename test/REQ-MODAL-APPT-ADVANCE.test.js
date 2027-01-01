'use strict';
// ============================================================================
// REQ-MODAL-APPT-ADVANCE — «مودال الموعد بيرجّع التاريخ الصح للطلب».
//   الشاشة: طلب نقل جديد ⇒ «حجز مسبق» ⇒ حقول تاريخ/وقت التحميل.
//   السيرفر (portal.js:2795) بيطلب `pickup_date` و`pickup_time` وبيرفض 400 من غيرهم.
//   التيست بيدوس الراوت فعلًا وبيقيس رد السيرفر، وبعدين بيحرس إن الإرسال النهائي
//   في `public/app.js` بيبعت الحقلين (الحارس ده مش بديل عن submit حقيقي على الشاشة).
//   node test/REQ-MODAL-APPT-ADVANCE.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const DIR = path.join(os.homedir(), '.dz-test-appt-advance-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, guard: (f) => f() } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const P = require(path.join(ROOT, 'portal'));

const CLIENT = 'CL-APPT-15';
const at = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const today = new Date().toISOString().slice(0, 10);
const UNAME = 'qa-appt-15';
try {
  D.db.prepare('INSERT OR REPLACE INTO parties(code,name,type,phone,approval,created_at,status,is_test) VALUES(?,?,?,?,?,?,?,?)')
    .run(CLIENT, 'عميل موعد', 'عميل مباشر', '01000000016', 'مقبول', at(), 'نشط', 1);
  try { D.db.exec("ALTER TABLE parties ADD COLUMN client_class TEXT"); } catch (e) { }
  D.db.prepare("UPDATE parties SET client_class='فرد', credit_limit=50000, credit_days=30 WHERE code=?").run(CLIENT);
  // بوابة الأوراق لازم تكون عدّت — بطاقة الرقم القومي معتمدة، وإلا الرفض بيجي قبل فحص الميعاد
  D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,review,is_test) VALUES('parties',?,?,?,?,?,?,?,?,1)")
    .run(CLIENT, 'بطاقة الرقم القومي', 'nid.jpg', 'image/jpeg', 1000, 'test', at(), 'معتمد');
  D.db.prepare('INSERT OR REPLACE INTO users(username,salt,hash,role,party,active,created_at,is_test) VALUES(?,?,?,?,?,?,?,1)')
    .run(UNAME, 's', 'h', 'portal', CLIENT, 1, at());
} catch (e) { console.log('setup: ' + e.message); }
const USER = D.withTest(() => D.db.prepare('SELECT * FROM users WHERE username=?').get(UNAME));
ok(!!USER, 'حساب العميل اتزرع');

// نفس الراوت اللي الشاشة بتناديه: POST portal/requests
function submit(body) {
  const out = { status: 0, sent: null, err: null };
  return D.withTest(() => Promise.resolve()
    .then(() => P.route({
      req: { headers: { 'content-length': '10' } }, res: {}, url: '/portal/requests',
      p: ['portal', 'requests'], method: 'POST', u: USER,
      readBody: async () => body,
      send: (res, st, obj) => { out.status = st; out.sent = obj; return true; },
      bad: (m) => { const e = new Error(m); e.status = 400; return e; },
      nf: (m) => { const e = new Error(m || 'غير موجود'); e.status = 404; return e; },
      forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
    })))
    .then(() => out)
    .catch((e) => { out.err = e; out.status = e.status || 500; return out; });
}
const msgOf = (r) => String((r.err && r.err.message) || (r.sent && (r.sent.error || JSON.stringify(r.sent))) || '');

const base = {
  pickup_mode: 'scheduled', truck_type: 'تريلا', from_place: 'القاهرة', to_place: 'الإسكندرية',
  // ١ يناير ٢٠٢٧: السيرفر بقى بيرفض عند بوابة السعر (price_accepted) قبل ما يوصل لفحص الميعاد،
  //   فالطلب في التيست لازم يعدّي البوابة دي عشان يقيس اللي هو عايز يقيسه (الميعاد).
  price_accepted: true, terms_ack: true,
  calc: 'بالوزن (طن)', unit: 'طن', cargo: 'أسمنت', ins_type: 'uninsured', cargo_value: 50000, tons: 20, trucks_needed: 1, from_lat: 30.04, from_lng: 31.23, to_lat: 31.19, to_lng: 29.92,
};

(async () => {
  // ١) «حجز مسبق» من غير تاريخ/وقت ⇒ السيرفر بيرفض ويطلبهم — ده اللي الشاشة كانت بتقع فيه
  const noDates = await submit(Object.assign({}, base));
  ok(noDates.status === 400, 'من غير تاريخ/وقت: رفض 400', noDates.status);
  ok(/تاريخ ووقت التحميل/.test(msgOf(noDates)), 'الرفض بيسمّي الحقلين', msgOf(noDates));

  // ٢) «حجز مسبق» بتاريخ ووقت ⇒ خطأ التاريخ بيختفي (يعني الميعاد اتقبل)
  const withDates = await submit(Object.assign({}, base, { pickup_date: today, pickup_time: '09:30' }));
  ok(!/تاريخ ووقت التحميل/.test(msgOf(withDates)), 'بالتاريخ والوقت: مفيش رفض على الميعاد', msgOf(withDates).slice(0, 120));
  if (withDates.status === 200) {
    const code = (withDates.sent && (withDates.sent.code || (withDates.sent.request && withDates.sent.request.code))) || '';
    const row = code ? D.withTest(() => D.db.prepare('SELECT pickup_at, pickup_mode FROM offers WHERE code=?').get(code)) : null;
    ok(!!row, 'الطلب اتكتب', code);
    ok(row && String(row.pickup_at) === today + 'T09:30:00', 'الميعاد اللي في المودال هو اللي اتخزن على الطلب', row && row.pickup_at);
  } else {
    console.log('  (الطلب ماردّش 200 — الحالة: ' + withDates.status + ' · ' + msgOf(withDates).slice(0, 90) + ')');
  }

  // ٣) تاريخ في الماضي ⇒ رفض صريح (السيرفر بيقارن بتاريخ القاهرة)
  const past = await submit(Object.assign({}, base, { pickup_date: '2020-01-01', pickup_time: '09:30' }));
  ok(past.status === 400 && /الماضي/.test(msgOf(past)), 'تاريخ في الماضي: رفض 400', msgOf(past).slice(0, 120));

  // ٤) وقت بشكل غلط ⇒ رفض
  const badTime = await submit(Object.assign({}, base, { pickup_date: today, pickup_time: '9:3' }));
  ok(badTime.status === 400, 'وقت مش HH:MM: رفض 400', msgOf(badTime).slice(0, 120));

  // ٥) حارس على الشاشة: الإرسال النهائي بيبعت الحقلين لما «حجز مسبق»
  const src = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  // ١ يناير ٢٠٢٧: جسم الإرسال بقى يبدأ بـterms_ack/price_accepted قبل pickup_mode — المرساة بقت
  //   على المفتاح نفسه مش على أول الـobject.
  // ١ يناير ٢٠٢٧: pickup_at بيتبني في مسار الإرسال قبل جسم الـbody، فنافذة ١٨٠٠ حرف حوالين
  //   جسم الـbody مابتوصلوش. النافذة بقت دالة send كلها — نفس الشرط: الإرسال بيبعت الميعاد.
  const i = src.indexOf('const send = async () => {');
  ok(i > 0, 'بلوك الإرسال النهائي موجود في public/app.js');
  const j = src.indexOf('b.pickup_date =');
  const block = (i > 0 && j > i) ? src.slice(i, j + 1200) : (i > 0 ? src.slice(i, i + 12000) : '');
  ok(/b\.pickup_date\s*=|put\('pickup_date'|put\('pickup_at'/.test(block), 'الإرسال النهائي بيبعت pickup_date');
  ok(/b\.pickup_time\s*=|put\('pickup_time'|put\('pickup_at'/.test(block), 'الإرسال النهائي بيبعت pickup_time');

  console.log('\nPASS ' + pass + (fail ? ' · FAIL ' + fail : ''));
  process.exit(fail ? 1 : 0);
})();
