'use strict';
// ============================================================================
// test/trip01-new-order.test.js — TRIP-01 «إنشاء طلب نقل جديد» (حزمة P01)
//
// البند معناه: العميل ينشئ طلب نقل جديد من بوابته، الطلب بيتسجل بكود وحالة،
// والمعالج (٦ خطوات) مايعملش مسودة جديدة مع كل «التالي»، ومراجعة الطلب مابتخفيش
// حقول الدفع، وترقيم الخطوات مايتكسروش لما الحقول تتنقل بين الخطوات.
//
// إصلاحات ٣١ ديسمبر ٢٠٢٦ اللي التيست بيحرسها:
//   WIZARD-EACH-ADVANCE-CREATES-DRAFT — مسودة واحدة مفتوحة لكل حساب (portal.js)
//   ORDER-REVIEW-HIDES-PAYMENT        — وحدة الحساب وسعر الوحدة وطريقة الدفع في المراجعة (public/app.js)
//   ORDER-WIZARD-NUMBERING-SKIP       — الترقيم بيتحسب من ترتيب الخطوات (public/app.js)
//   ORDER-WIZARD-REQUIRED-MISMATCH     — علامة «طول الشاحنة» بتتبع نفس شرط التحقق (public/app.js)
//
// ملاحظة منهجية: التيست بيقيس الردود اللي الشاشة بتستقبلها + الكود نفسه. القراءة المباشرة
// من القاعدة بعد الكتابة مش موثوقة في نفس العملية (اتصال القراءة بياخد لقطة WAL قديمة) —
// وده مكتوب صراحة في تعليق test/g3a-APP-CARGO-VALUE-FIELD.test.js. الإثبات الحي على تيست
// (مسودة واحدة + طلب متسجل) هو اللي بيغطي القراءة، ومكانه في صف البند في الشيت.
//
// التشغيل: node test/trip01-new-order.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const N = require('./_named')('TRIP-01');

const DIR = path.join(os.homedir(), '.dz-test-trip01-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PO = require('../portal');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };

async function call(p, method, u, body) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
  try {
    const prepare = (e, input) => ({ out: Object.assign({}, input) });
    await PO.route({ req, res, url: new URL('http://x/api/' + p.join('/')), p, method, u, send, prepare, readBody: async () => JSON.parse(JSON.stringify(body || {})), bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { status: res.status, payload: res.payload, error: null };
  } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}

const CLIENT = { id: 91, username: 't1_client', role: 'portal', name: 'عميل طلب جديد', party: 'CD-T1' };
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,approval,credit_limit,client_class) VALUES(?,?,?,?,?,?,?,?)').run('CD-T1', 'عميل طلب جديد', 'عميل مباشر', 'نشط', t, 'معتمد', 1000000, 'شركة');
  D.db.prepare('INSERT INTO users(username,name,role,party,perms,salt,hash,active,must_change,email_verified) VALUES(?,?,?,?,?,?,?,?,?,?)').run('t1_client', 'عميل', 'portal', 'CD-T1', JSON.stringify({ owner: true, request: true }), 's', 'h', 1, 0, 1);
  // أوراق العميل — بوابة الأوراق بتمنع أي طلب قبلها (CLIENT-DOCS-GATE)
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)').run('parties', 'CD-T1', kind, 'a.jpg', 'image/jpeg', 10, 'x', t, 'test');
  D.bump();

  // ── ١) المسودة: المعالج بياخد كود مسودة من أول «التالي» ──────────────────
  const d1 = await call(['portal', 'requests', 'draft'], 'POST', CLIENT, {});
  N.ok(d1.status === 200 && !!(d1.payload && d1.payload.code), '١) أول «التالي» بيعمل مسودة بكود', { status: d1.status, error: d1.error, payload: d1.payload });
  N.ok(d1.payload && d1.payload.status === 'مسودة', '٢) المسودة بترجع بحالة «مسودة»', d1.payload);

  // ── ٢) المسودة بتتقرا قبل ما تتكتب: مسودة واحدة مفتوحة لكل حساب ─────────
  // (السلوك الحي على تيست: نداءين متتاليين بيرجّعوا نفس الكود + reused=true)
  // نداءين في عمليتين مستقلتين على نفس قاعدة التيست: إعادة استعمال المسودة مش قابلة للقياس في عملية واحدة
  // (القراءة على نفس الاتصال بعد الكتابة بترجّع لقطة WAL قديمة — موثّق في g3a-APP-CARGO-VALUE-FIELD.test.js).
  const { spawnSync } = require('node:child_process');
  const _step = () => { const r = spawnSync(process.execPath, [path.join(__dirname, '_draft-step.js'), 'CD-T1', 't1_client'], { env: Object.assign({}, process.env, { DATA_DIR: process.env.DATA_DIR }), encoding: 'utf8' }); try { return JSON.parse(String(r.stdout || '').trim().split('\n').pop()); } catch (e) { return { error: 'bad output: ' + String(r.stdout || '').slice(0, 120) + String(r.stderr || '').slice(0, 120) }; } };
  const s1 = _step();
  const s2 = _step();
  N.ok(s1.status === 200 && s2.status === 200 && s1.code && s2.code && s1.code === s2.code && s2.reused === true, '٣) المسودة بتتعاد استعمالها — نداءين في عمليتين بيرجّعوا نفس الكود وreused=true', { first: s1, second: s2 });
  // ٤) العزل: عميل تاني مابياخدش مسودة عميل — كل حساب بمسودته
  const CLIENT2 = { id: 92, username: 't1_client2', role: 'portal', name: 'عميل تاني', party: 'CD-T2' };
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,approval,credit_limit,client_class) VALUES(?,?,?,?,?,?,?,?)').run('CD-T2', 'عميل تاني', 'عميل مباشر', 'نشط', t, 'معتمد', 1000000, 'شركة');
  D.db.prepare('INSERT INTO users(username,name,role,party,perms,salt,hash,active,must_change,email_verified) VALUES(?,?,?,?,?,?,?,?,?,?)').run('t1_client2', 'عميل تاني', 'portal', 'CD-T2', JSON.stringify({ owner: true, request: true }), 's', 'h', 1, 0, 1);
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)').run('parties', 'CD-T2', kind, 'a.jpg', 'image/jpeg', 10, 'x', t, 'test');
  D.bump();
  const d2 = await call(['portal', 'requests', 'draft'], 'POST', CLIENT2, {});
  N.ok(d2.status === 200 && d2.payload && d2.payload.code && d2.payload.code !== d1.payload.code, '٤) مسودة عميل تاني مابتتسرقش — كل حساب بياخد مسودته', { mine: d1.payload, other: d2.payload, error: d2.error });

  // ── ٣) إرسال طلب جديد كامل بيرد بكود (ده اللي الشاشة بتعرضه) ────────────
  const base = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck_type: 'تريلا', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, cargo: 'حديد', ins_type: 'uninsured', cargo_value: 850000, deliver_by: day(10), calc: 'بالوزن (طن)', unit: 'طن', unload_papers: 'توقيع إلكتروني مجاني', pay_method: 'كاش', pay_terms: 'كامل عند التسليم' };
  const sent = await call(['portal', 'requests'], 'POST', CLIENT, base);
  N.ok(sent.status === 200, '٥) طلب نقل جديد كامل بيرد ٢٠٠ (مفيش ٤٠٠ ولا ٥٠٠)', { status: sent.status, error: sent.error });
  N.ok(!!(sent.payload && sent.payload.code), '٦) الطلب بيرجع بكود للعميل', sent.payload && sent.payload.code);

  // ── ٤) نفس الطلب ناقص حقل جوهري بيترفض برسالة مفهومة ────────────────────
  const noTruck = await call(['portal', 'requests'], 'POST', CLIENT, Object.assign({}, base, { truck_type: '' }));
  N.ok(noTruck.status === 400 && /نوع النقل/.test(String(noTruck.error || '')), '٧) طلب من غير نوع نقل بيترفض برسالة عن نوع النقل', { status: noTruck.status, error: noTruck.error });

  // ── ٥) إلغاء طلب لسه مسودة (ORDER-CANCEL-RETURNS-UNKNOWN-STATE) ─────────
  const G = require('../gates');
  const cancelDraft = G.clientCanCancel({ status: 'مسودة', created_at: D.now() }, []);
  N.ok(cancelDraft.ok === true && cancelDraft.code === 'OK', '٨) العميل يقدر يلغي طلب لسه مسودة — مش «حالة غير معروفة»', { code: cancelDraft.code, key: cancelDraft.key });
  const cancelFresh = G.clientCanCancel({ status: 'جديد' }, []);
  N.ok(cancelFresh.ok === true, '٩) وإلغاء طلب «جديد» زي ما كان', cancelFresh.code);

  // ── ٦) المعالج على الشاشة ──────────────────────────────────────────────
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  N.ok(/const numberWizard = \(\) => \{/.test(APP) && /numberWizard\(\);/.test(APP), '١٠) ترقيم خطوات المعالج بيتحسب من ترتيب الخطوات، مش أرقام مكتوبة بالإيد', 'numberWizard مش موجود');
  const iR = APP.indexOf('const reviewNodes = () => {');
  const rv = APP.slice(iR, iR + 3500);
  N.ok(/add\('وحدة الحساب'/.test(rv), '١١) مراجعة الطلب بتعرض وحدة الحساب', 'ناقصة');
  N.ok(/add\('سعر الوحدة'/.test(rv), '١٢) مراجعة الطلب بتعرض سعر الوحدة', 'ناقصة');
  N.ok(/add\('طريقة الدفع'/.test(rv), '١٣) مراجعة الطلب بتعرض طريقة الدفع', 'ناقصة');
  N.ok(/const syncJumboLbl = \(\) =>/.test(APP) && /needsLen\(\) \? 'طول الشاحنة \*'/.test(APP), '١٤) علامة «طول الشاحنة» بتتبع نفس شرط التحقق (مش اختياري في الظاهر وإجباري في الفحص)', 'syncJumboLbl مش موجود');

  N.done();
})().catch((e) => { console.log('✗ x TRIP-01: CRASH — ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); process.exit(1); });
