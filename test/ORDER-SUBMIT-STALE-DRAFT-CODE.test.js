'use strict';
// ============================================================================
// ORDER-SUBMIT-STALE-DRAFT-CODE — «رقم الطلب غير معروف.» عند إرسال طلب من العميل.
//   العميل بيبعت `code` (كود المسودة) مع الإرسال. لو المسودة مش موجودة على السيرفر
//   (قاعدة اتعملها restart / مسودة قديمة / كود من جلسة تانية) السيرفر بيرفض 400
//   والطلب كله بيضيع. التيست بيدوس الراوت فعلًا وبيقيس الرد، وبعدين بيحرس إن
//   الإرسال النهائي بيرجع يبعت طلب جديد من غير الكود بدل ما يرمي شغل العميل.
//   node test/ORDER-SUBMIT-STALE-DRAFT-CODE.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const DIR = path.join(os.homedir(), '.dz-test-stale-draft-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, guard: (f) => f() } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const P = require(path.join(ROOT, 'portal'));

const CLIENT = 'CL-STALE-15';
const UNAME = 'qa-stale-15';
const at = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const today = new Date().toISOString().slice(0, 10);
try {
  D.db.prepare('INSERT OR REPLACE INTO parties(code,name,type,phone,approval,created_at,status,is_test) VALUES(?,?,?,?,?,?,?,?)')
    .run(CLIENT, 'عميل كود', 'عميل مباشر', '01000000017', 'مقبول', at(), 'نشط', 1);
  try { D.db.exec('ALTER TABLE parties ADD COLUMN client_class TEXT'); } catch (e) { }
  D.db.prepare("UPDATE parties SET client_class='فرد', credit_limit=50000, credit_days=30 WHERE code=?").run(CLIENT);
  D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,review,is_test) VALUES('parties',?,?,?,?,?,?,?,?,1)")
    .run(CLIENT, 'بطاقة الرقم القومي', 'nid.jpg', 'image/jpeg', 1000, 'test', at(), 'معتمد');
  D.db.prepare('INSERT OR REPLACE INTO users(username,salt,hash,role,party,active,created_at,is_test) VALUES(?,?,?,?,?,?,?,1)')
    .run(UNAME, 's', 'h', 'portal', CLIENT, 1, at());
} catch (e) { console.log('setup: ' + e.message); }
const USER = D.withTest(() => D.db.prepare('SELECT * FROM users WHERE username=?').get(UNAME));
ok(!!USER, 'حساب العميل اتزرع');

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
const msgOf = (r) => String((r.err && r.err.message) || (r.sent && (r.sent.error || '')) || '');

const base = { price_accepted: true,
  pickup_mode: 'scheduled', pickup_date: today, pickup_time: '09:30',
  truck_type: 'تريلا', from_place: 'القاهرة', to_place: 'الإسكندرية',
  calc: 'بالوزن (طن)', unit: 'طن', cargo: 'أسمنت', tons: 20, trucks_needed: 1,
  from_lat: 30.04, from_lng: 31.23, to_lat: 31.19, to_lng: 29.92,
  ins_type: 'uninsured', cargo_value: 50000,
};

(async () => {
  // ١) كود مسودة مش موجود على السيرفر ⇒ **مش خطأ** — الطلب بيكمّل كطلب جديد
  //    (كان بيرجع ٤٠٠ «رقم الطلب غير معروف.» ويرمي شغل العميل — عَرَض الـQA)
  const stale = await submit(Object.assign({}, base, { code: 'ORD-2026-999999' }));
  ok(!/رقم الطلب غير معروف/.test(msgOf(stale)), 'كود مش موجود: مفيش رفض «رقم الطلب غير معروف»', msgOf(stale).slice(0, 90));
  ok(stale.status !== 400 || !/رقم الطلب غير معروف/.test(msgOf(stale)), 'مش بيرجع ٤٠٠ بسبب الكود', stale.status);

  // ٢) نفس الطلب من غير كود ⇒ مفيش رفض على الكود (الكود هو المشكلة مش الطلب)
  const noCode = await submit(Object.assign({}, base));
  ok(!/رقم الطلب غير معروف/.test(msgOf(noCode)), 'من غير كود: مفيش رفض على الكود', msgOf(noCode).slice(0, 90));

  // ٣) مسودة حقيقية بكودها ⇒ بتتلاقى (مش «غير معروف»)
  D.db.prepare("INSERT INTO offers(code,client,status,created_at,from_place,to_place,date,is_test) VALUES(?,?,?,?,?,?,?,1)")
    .run('ORD-QA-DRAFT-1', CLIENT, 'مسودة', at(), 'القاهرة', 'الإسكندرية', today);
  try { if (typeof D.bump === 'function') D.bump(); } catch (e) { }
  const withDraft = await submit(Object.assign({}, base, { code: 'ORD-QA-DRAFT-1' }));
  ok(!/رقم الطلب غير معروف/.test(msgOf(withDraft)), 'مسودة موجودة: الكود اتقبل', msgOf(withDraft).slice(0, 90));

  // ٥) الرفض الحقيقي بيفضل: كود لطلب **موجود ومش مسودة** ⇒ «أُرسل بالفعل»
  D.db.prepare("INSERT INTO offers(code,client,status,created_at,from_place,to_place,date,is_test) VALUES(?,?,?,?,?,?,?,1)")
    .run('ORD-QA-SENT-1', CLIENT, 'قيد التسعير', at(), 'القاهرة', 'الإسكندرية', today);
  try { if (typeof D.bump === 'function') D.bump(); } catch (e) { }
  const sent = await submit(Object.assign({}, base, { code: 'ORD-QA-SENT-1' }));
  ok(sent.status === 400 && /أُرسل بالفعل/.test(msgOf(sent)), 'طلب مُرسل بكوده: رفض 400 «أُرسل بالفعل»', msgOf(sent).slice(0, 90));

  // ٤) حارس على الشاشة: الإرسال بيعيد المحاولة من غير الكود
  const src = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  const i = src.indexOf('ORDER-SUBMIT-STALE-DRAFT-CODE');
  ok(i > 0, 'بلوك معالجة الكود القديم موجود');
  const block = i > 0 ? src.slice(i, i + 900) : '';
  ok(/delete _b2\.code/.test(block), 'النسخة التانية بتشيل الكود');
  ok(/api\('portal\/requests'/.test(block), 'بتبعت طلب جديد فعلًا');

  console.log('\nPASS ' + pass + (fail ? ' · FAIL ' + fail : ''));
  process.exit(fail ? 1 : 0);
})();
