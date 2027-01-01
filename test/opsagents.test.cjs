'use strict';
/* اختبار وكلاء التشغيل (opsagents.js) — بند 584 و585، أمر محمد 2026-12-18.
   بيشتغل من غير سيرفر: بنحقن بديل لـ./db بقاعدة SQLite حقيقية في الذاكرة (node:sqlite).
   التغطية: تسجيل الاقتراح وسببه، منع التكرار في نفس اليوم، احترام الرفض، مفتاح إيقاف لكل وكيل،
   الاعتماد بيكتب السعر على الطلب ومابيبعتش حاجة، والرفض مابيكتبش.
   node test/opsagents.test.cjs */
process.env.DZ_TEST_PINNED_DATA_DIR = '1';
const { DatabaseSync } = require('node:sqlite');
let mem = new DatabaseSync(':memory:');
const rowsWritten = [];
const audits = [];
const fake = {
  db: mem,
  getSettings: () => (Object.assign({}, fake._settings)),
  setSetting: (k, v) => { fake._settings[k] = v; },
  audit: (u, a, e, c, d) => audits.push({ u, a, e, c, d }),
  tx: (fn) => fn(),
  getRow: (t, code) => { try { return mem.prepare('SELECT * FROM "' + t + '" WHERE code=?').get(code) || null; } catch (e) { return null; } },
  update: (t, code, patch, user) => { rowsWritten.push({ t, code, patch, user }); return true; },
  now: () => '2026-12-18T00:00:00.000Z',
  _settings: {}
};
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fake, children: [], paths: [] };
const OA = require('../opsagents');
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('ok   - ' + msg); } else { fail++; console.log('FAIL - ' + msg); } }

const base = { agent: 'pricing', kind: 'price', ref_entity: 'offers', ref_code: 'ORD-1', title: 'سعر مقترح 5,000 ج',
  reason: 'من معادلة التسعير المعتمدة: 200 كم · 500 ج/طن', payload: { price: 5000 }, dedupe: 'pricing|offers|ORD-1|2026-12-18' };
const id1 = OA.putSuggestion(base);
ok(id1 > 0, 'الاقتراح اتسجل وله رقم');
let n = mem.prepare('SELECT COUNT(*) c FROM agent_suggestions').get().c;
ok(n === 1, 'صف واحد بعد أول تسجيل');
const id2 = OA.putSuggestion(Object.assign({}, base, { payload: { price: 5200 }, reason: 'تحديث' }));
ok(id2 === id1, 'نفس اليوم: تحديث الاقتراح مش صف جديد');
n = mem.prepare('SELECT COUNT(*) c FROM agent_suggestions').get().c;
ok(n === 1, 'لسه صف واحد');
const p1 = OA.listSuggestions('pricing', 'pending', 10)[0];
ok(p1 && p1.payload.price === 5200, 'الحمولة اتحدثت لآخر حساب');

OA.decide(id1, 'reject', { username: 'qa', name: 'QA' }, 'مش مناسب');
const id3 = OA.putSuggestion(base);
ok(id3 === 0, 'بعد الرفض: مفيش اقتراح جديد في نفس اليوم');
ok(OA.listSuggestions('pricing', 'pending', 10).length === 0, 'مفيش مفتوح بعد الرفض');

ok(OA.isOn('pricing') === false, 'الوكيل مقفول افتراضيًا (قرار محمد: أول تشغيل قرار)');
OA.setOn('pricing', false, 'qa');
ok(OA.isOn('pricing') === false, 'مفتاح الإيقاف بيوقف الوكيل');
const offRun = OA.runAgent('pricing');
ok(offRun && offRun.off === true, 'وكيل موقوف مايشتغلش حتى لو اتطلب');
OA.setOn('pricing', true, 'qa');
ok(OA.isOn('pricing') === true, 'المفتاح بيرجع يشغّله');
ok(OA.isOn('collect') === false, 'باقي الوكلاء لسه مقفولين — كل وكيل لوحده');
ok(audits.some((a) => a.a === 'agent_off'), 'الإيقاف اتسجل في audit');

mem.exec('CREATE TABLE IF NOT EXISTS offers(code TEXT PRIMARY KEY, price REAL, price_reason TEXT)');
mem.prepare('INSERT INTO offers(code, price, price_reason) VALUES(?,?,?)').run('ORD-2', null, null);
const sid = OA.putSuggestion(Object.assign({}, base, { ref_code: 'ORD-2', dedupe: 'pricing|offers|ORD-2|2026-12-18', payload: { price: 7300 } }));
rowsWritten.length = 0;
const acc = OA.decide(sid, 'accept', { username: 'qa', name: 'QA' });
ok(acc.status === 'accepted', 'الاعتماد رجع accepted');
ok(rowsWritten.length === 1 && rowsWritten[0].t === 'offers' && rowsWritten[0].patch.price === 7300, 'السعر اتكتب على الطلب');
ok(String(rowsWritten[0].patch.price_reason || '').indexOf('وكيل التسعير') === 0, 'سبب السعر مكتوب ومصدّره الوكيل');
ok(rowsWritten[0].patch.status === undefined, 'الاعتماد ما غيّرش حالة الطلب');
ok(audits.some((a) => a.a === 'agent_price_accept'), 'الاعتماد اتسجل في audit');
let threw = false;
try { OA.decide(sid, 'accept', { username: 'qa' }); } catch (e) { threw = e.status === 400; }
ok(threw, 'اعتماد تاني لنفس الاقتراح مرفوض');

mem.prepare('UPDATE offers SET price=? WHERE code=?').run(9000, 'ORD-2');
const sid2 = OA.putSuggestion(Object.assign({}, base, { ref_code: 'ORD-2', dedupe: 'pricing|offers|ORD-2|2026-12-19', payload: { price: 7300 } }));
threw = false;
try { OA.decide(sid2, 'accept', { username: 'qa' }); } catch (e) { threw = e.status === 400; }
ok(threw, 'طلب بقى له سعر: مفيش كتابة فوق سعر موجود');

const cfg = { tiers: [] };
const fakeQuote = (c, inp, bad) => {
  if (inp.from && inp.to) throw bad('مش لاقيين المكان');
  return { price: 12345.6, per_ton: 1028.8, km: 240.5, tons: 12, trucks: 1, truck_capacity: 30,
    lines: [{ label: 'سعر الطن من شرائح المسافة', detail: '240.5 كم', value: 1028.8 }, { label: 'زيادة الوقود 9.76%', detail: '', value: 12345.6 }] };
};
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const r = OA.priceOne({ from_place: 'القاهرة - العبور', to_place: 'الإسكندرية - الدخيلة', tons: 12, distance_km: 240.5 }, cfg, fakeQuote, bad);
ok(r && r.price === 12345.6, 'السعر جاي من المعادلة');
ok(r.km_source === 'request', 'لما الأماكن مش في الكتالوج: المسافة من الطلب');
ok(String(r.reason).indexOf('معادلة التسعير') >= 0 && String(r.reason).indexOf('وقود') >= 0, 'سطر السبب فيه المعادلة والسولار');

const ov = OA.overview();
ok(ov.agents.length === 6, 'ستة وكلاء في الشاشة');
ok(ov.agents.map((a) => a.key).join(',') === 'pricing,collect,movement,assign,followup,eta', 'الترتيب: تسعير ثم تحصيل ثم حركة ثم إسناد ثم متابعة ثم توقع وصول');
ok(ov.policy.auto_send === false && ov.policy.auto_money === false, 'السياسة معلنة: صفر إرسال وصفر قرار مالي');
ok(ov.policy.default_on === false, 'السياسة معلنة: مقفول افتراضيًا');

// ---------- 8) وكيل التحصيل: مسودة تذكير مكتوبة + سبب فيه الأعمار ----------
const pr = { code: 'CD-9', name: 'شركة النور', total: 425000, b0: 0, b30: 50000, b60: 0, b90: 375000, credit_days: 30, over: true };
const draft = OA.collectDraft(pr);
ok(draft.indexOf('شركة النور') >= 0 && draft.indexOf('425,000') >= 0, 'المسودة فيها اسم العميل والإجمالي');
ok(draft.indexOf('375,000') >= 0, 'المسودة فيها أعمار التأخير بالفلوس');
ok(draft.indexOf('30') >= 0, 'المسودة بتذكر شروط الدفع');
const why = OA.collectReason(pr);
ok(why.indexOf('425,000') >= 0 && why.indexOf('تجاوز الجدارة الائتمانية') >= 0, 'سبب التحصيل فيه المبلغ والتجاوز');
ok(OA.collectDraft({ name: 'x', total: 100 }).indexOf('ديزل') >= 0, 'المسودة بتوقع باسم ديزل');

// ---------- 9) قاعدة فاضية/قديمة من غير جداول: 200 بقايمة فاضية، مش 500 ----------
mem.exec('DROP TABLE IF EXISTS agent_suggestions');
mem.exec('DROP TABLE IF EXISTS agent_runs');
let boom = null, ov2 = null, ls2 = null;
try { ov2 = OA.overview(); } catch (e) { boom = e; }
ok(!boom, 'overview على قاعدة من غير جداول مايرميش');
ok(ov2 && ov2.agents.length === 6, 'لسه بيرجع الستة وكلاء');
ok(ov2 && ov2.agents.every((a) => a.pending === 0 && a.last_run === null), 'كله أصفار من غير ما يفترض بيانات');
try { ls2 = OA.listSuggestions(null, 'pending', 10); } catch (e) { boom = e; }
ok(!boom && Array.isArray(ls2) && ls2.length === 0, 'الاقتراحات على قاعدة من غير جدول = قايمة فاضية');
let dboom = null;
try { OA.decide(1, 'accept', { username: 'qa' }); } catch (e) { dboom = e; }
ok(dboom && dboom.status === 404, 'اعتماد اقتراح مش موجود = 404 مفهوم مش 500');

// ---------- 10) وكيل الحركة: مسافات + رصد توقف + انحراف + توقع وصول ----------
const C = { lat: 30.0, lng: 31.0 }, A2 = { lat: 30.0, lng: 31.1 };
const d1 = OA.havKm(C, A2);
ok(d1 > 9 && d1 < 11, 'المسافة بين نقطتين ~10 كم (اتجاه شرق)');
ok(Math.abs(OA.havKm(C, C)) < 0.001, 'نفس النقطة = صفر');
const onLine = { lat: 30.0, lng: 31.05 }, offLine = { lat: 30.1, lng: 31.05 };
ok(OA.offLineKm(onLine, C, A2) < 0.5, 'نقطة على الخط = انحراف ~صفر');
ok(OA.offLineKm(offLine, C, A2) > 10, 'نقطة بعيدة عن الخط = انحراف كبير');
const t0 = 1797552000000;
const pts = [
  { lat: 30.0, lng: 31.0, speed: 60, ts: t0 },
  { lat: 30.0, lng: 31.01, speed: 0, ts: t0 + 10 * 60000 },
  { lat: 30.0, lng: 31.01, speed: 0, ts: t0 + 50 * 60000 },
  { lat: 30.0, lng: 31.01, speed: 0, ts: t0 + 95 * 60000 },
  { lat: 30.0, lng: 31.02, speed: 55, ts: t0 + 100 * 60000 }
];
const sp = OA.stopSpan(pts);
ok(sp.minutes === 85, 'رصد التوقف: 85 دقيقة (من أول نقطة سرعة صفر لآخرها)');
ok(OA.stopSpan([{ lat: 30, lng: 31, speed: 60, ts: t0 }]).minutes === 0, 'عربية ماشية = مفيش توقف');
const eta = OA.etaFrom(pts, 90, 45);
ok(eta && eta.hours === 2, 'توقع الوصول: 90 كم بسرعة 45 = ساعتين');

// ---------- 11) الـETA بتتغير لما النقاط تتقدم (اختبار دائم) ----------
const e1 = OA.etaFrom([{ lat: 30, lng: 31 }], 90, 45);
const e2 = OA.etaFrom([{ lat: 30, lng: 31 }], 20, 45);
ok(e1.hours === 2 && e2.hours === 0.4, 'الـETA بتنزل لما المسافة المتبقية تنزل (2 ساعة ثم 0.4)');
ok(e2.hours < e1.hours, 'الوقت المتوقع بيقل مع تقدم النقاط');

// ---------- 12) الخطأ مايتحولش لصفر صامت: بيرجع في الرد ----------
OA.setOn('movement', true, 'qa');
const mv = OA.runAgent('movement');
ok(mv && typeof mv.error === 'string' && mv.error.length > 0, 'جدول التتبع مش موجود: بيرجع error مش صفر صامت');
ok(mv.scanned === 0 && mv.made === 0, 'ومعاه اصفار صريحة');

// ---------- 13) وكيل الاسناد: الاعتماد بيكتب العربية على النقلة ----------
mem.exec('CREATE TABLE IF NOT EXISTS operations(code TEXT PRIMARY KEY, truck TEXT, plate TEXT, supplier TEXT)');
mem.prepare('INSERT INTO operations(code, truck, plate, supplier) VALUES(?,?,?,?)').run('OP-9', null, null, null);
mem.exec('CREATE TABLE IF NOT EXISTS agent_suggestions(id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT, kind TEXT, ref_entity TEXT, ref_code TEXT, title TEXT, reason TEXT, payload TEXT, score REAL, status TEXT DEFAULT pending, decided_by TEXT, decided_at TEXT, decision_note TEXT, created_at TEXT, updated_at TEXT, dedupe TEXT UNIQUE)');
const sid3 = OA.putSuggestion({ agent: 'assign', kind: 'truck', ref_entity: 'operations', ref_code: 'OP-9', title: 'اقتراح عربية', reason: 'اقرب عربية', payload: { candidates: [{ truck: 'TR-1', plate: 'ABC 123', supplier: 'SP-1' }] }, dedupe: 'assign|operations|OP-9|t' });
rowsWritten.length = 0;
const acc3 = OA.decide(sid3, 'accept', { username: 'qa', name: 'QA' });
ok(acc3.status === 'accepted', 'اعتماد اقتراح العربية نجح');
ok(rowsWritten.length === 1 && rowsWritten[0].t === 'operations' && rowsWritten[0].patch.truck === 'TR-1' && rowsWritten[0].patch.plate === 'ABC 123', 'العربية واللوحة اتكتبوا على النقلة');
ok(audits.some((a) => a.a === 'agent_truck_accept'), 'اعتماد العربية اتسجل في audit');

// ---------- 14) وكيل المتابعة: مسودات مكتوبة ----------
const dSilent = OA.followDraft('silent', 'شركة النور');
ok(dSilent.indexOf('شركة النور') >= 0 && dSilent.indexOf('ديزل') >= 0, 'مسودة العميل الساكت فيها الاسم والمرسل');
const dReply = OA.followDraft('no_reply', 'شركة النور', '5000 ج');
ok(dReply.indexOf('5000') >= 0 && dReply.indexOf('عرض السعر') >= 0, 'مسودة العرض بلا رد فيها السعر');
OA.setOn('followup', true, 'qa');
const fRun = OA.runAgent('followup');
ok(fRun && 'error' in fRun, 'وكيل المتابعة بيرجع نتيجة فيها error (مش بيرمي)');
ok(OA.isOn('collect') === false && OA.runAgent('collect').off === true, 'الوكيل المقفول مايشتغلش لما يتطلب');

// ---------- 15) توقع الوصول كمرحلة مستقلة ----------
const clk = OA.cairoClock(Date.now() + 3600000);
ok(/[0-9]{2}:[0-9]{2}/.test(clk), 'ساعة الوصول المتوقعة بصيغة وقت مفهومة');
OA.setOn('eta', true, 'qa');
const etaRun = OA.runAgent('eta');
ok(etaRun && 'error' in etaRun, 'وكيل توقع الوصول بيرجع نتيجة فيها error (مش بيرمي)');

console.log(pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
