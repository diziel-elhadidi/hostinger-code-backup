'use strict';
// ============================================================================
// DEPOSIT-MANUAL-EXEMPT — مفيش إعفاء ديبوزيت تلقائي للفردي؛ الإعفاء قرار يدوي من لوحة التحكم.
//   مصدر القرار: محمد ٢٨ ديسمبر ٨:٠٧م (عبر main) — «مفيش إعفاء من الديبوزيت للفردي في الوضع
//   الافتراضي، ومحمد يقدر يعدّيه من لوحة التحكم». الإعفاء: مين · إمتى · السبب · للمالك/الإدارة ·
//   ساري لحد ما يتشال · وكل إعفاء/إلغاء في التدقيق.
//   node test/deposit-manual-exempt.test.js
// ============================================================================
const H = require('./_evharness').boot('deposit-exempt');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'DEPOSIT-MANUAL-EXEMPT: ' + l, x);
const D = H.D, ins = H.ins;
const EX = require('../depositexempt');
const PG = require('../paygate');

ins('parties', { code: 'CL-FR', type: 'عميل مباشر', name: 'عميل فردي', status: 'نشط', approval: 'معتمد', client_class: 'فرد', national_id: '29001011234515', credit_limit: 0, credit_days: 0, commercial_reg: 'CR-9', tax_card: 'TX-9', address: 'القاهرة', phone_verified: 'نعم' });
ins('offers', { code: 'OF-FR', date: '2026-12-20', client: 'CL-FR', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', tons: 20, trucks_needed: 1, price: 61500, unit_price: null, currency: 'جنيه', s_currency: 'جنيه', is_test: 0 });
ins('operations', { code: 'OP-FR', offer: 'OF-FR', status: 'تحت التشغيل', start_date: '2026-12-21', tons: 20, c_rate: 61500, c_cur: 'جنيه', s_rate: 45000, s_cur: 'جنيه' });
D.bump();
const comp = require('../compute').computeAll();
const move = () => { try { return PG.checkMove('OP-FR', comp) || {}; } catch (e) { return { err: e.message, status: e.status }; } };

// ١) فردي بلا إعفاء ⇒ ديبوزيت مطلوب (حتى لو توثيقه كامل)
const r1 = move();
H.ok(r1.ok === false && Number(r1.required) > 0, 'فردي بلا إعفاء ⇒ ديبوزيت مطلوب', { ok: r1.ok, why: r1.why, req: r1.required });
H.ok(r1.why !== 'CLIENT_EXEMPT' && r1.why !== 'MANUAL_EXEMPT', 'مش معفي بأي شكل', r1.why);

// ٢) حساب مش إدارة يحاول يعفي ⇒ مرفوض
let e2 = null;
try { EX.grant(D.db, { party: 'CL-FR', reason: 'عميل قديم', by: 'acc1', role: 'accountant' }); } catch (e) { e2 = e; }
H.ok(!!e2 && e2.status === 403, 'المحاسب مايعفيش (٤٠٣)', e2 && e2.code);
let e2b = null;
try { EX.grant(D.db, { party: 'CL-FR', reason: '', by: 'mgr1', role: 'admin' }); } catch (e) { e2b = e; }
H.ok(!!e2b && e2b.code === 'NO_REASON', 'إعفاء بلا سبب مرفوض', e2b && e2b.code);

// ٣) إعفاء المالك ⇒ مفيش ديبوزيت
const g = EX.grant(D.db, { party: 'CL-FR', reason: 'اتفاق خاص مع المالك', by: 'mgr1', role: 'admin' }, { audit: (...a) => D.audit(...a) });
H.ok(!!g && g.active === 1 && g.granted_by === 'mgr1', 'الإعفاء اتسجل باسم اللي عمله وسببه', g && { by: g.granted_by, r: g.reason });
const r3 = move();
H.ok(r3.ok === true && r3.why === 'MANUAL_EXEMPT', 'بعد إعفاء المالك ⇒ مفيش ديبوزيت (MANUAL_EXEMPT)', { ok: r3.ok, why: r3.why });
H.ok(r3.exempt_by === 'mgr1' && !!r3.exempt_at, 'السبب والوقت بيوصلوا للبوابة', { by: r3.exempt_by, at: r3.exempt_at });
let e3 = null;
try { EX.grant(D.db, { party: 'CL-FR', reason: 'تاني', by: 'mgr1', role: 'admin' }); } catch (e) { e3 = e; }
H.ok(!!e3 && e3.status === 409, 'إعفاء مكرر مرفوض (٤٠٩)', e3 && e3.code);

// ٤) إلغاء الإعفاء ⇒ الديبوزيت رجع
let e4 = null;
try { EX.revoke(D.db, 'CL-FR', { role: 'accountant', by: 'acc1' }); } catch (e) { e4 = e; }
H.ok(!!e4 && e4.status === 403, 'المحاسب مايلغيش الإعفاء (٤٠٣)', e4 && e4.code);
H.ok(EX.revoke(D.db, 'CL-FR', { role: 'admin', by: 'mgr1', reason: 'انتهى الاتفاق' }, { audit: (...a) => D.audit(...a) }) === true, 'إلغاء الإعفاء بالإدارة');
const r4 = move();
H.ok(r4.ok === false && Number(r4.required) > 0, 'بعد الإلغاء ⇒ الديبوزيت رجع', { ok: r4.ok, why: r4.why, req: r4.required });
let e5 = null;
try { EX.revoke(D.db, 'CL-FR', { role: 'admin', by: 'mgr1' }); } catch (e) { e5 = e; }
H.ok(!!e5 && e5.status === 404, 'إلغاء إعفاء مش موجود ⇒ ٤٠٤', e5 && e5.code);

// ٥) التدقيق
const au = D.db.prepare("SELECT action FROM audit WHERE action LIKE 'deposit_exempt%' ORDER BY id").all().map((x) => x.action);
H.ok(au.indexOf('deposit_exempt_grant') >= 0 && au.indexOf('deposit_exempt_revoke') >= 0, 'الإعفاء والإلغاء مسجلين في التدقيق', au);

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
