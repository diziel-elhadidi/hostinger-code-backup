'use strict';
// ============================================================================
// بنود التسعير والمال والإشعارات — ٢١ ديسمبر ٢٠٢٦
//   UJ-PRICE-09 · UJ-PRICE-10 · UJ-RT-1 · UJ-TRUCK-04 · UJ-TRUCK-05 · UJ-TRUCK-06
//   UJ-SCORE-01-3 · UJ-SCORE-01-4 · UJ-NT-01 · UJ-I18N-8 · UJ-AI-3 · UJ-AI-6
//   node test/uj-money-notify-20261221.test.js
// كل سطر بيحمل رقم البند اللي بيثبته. اللي بيفشل معناه إن البند مش على الكوميت ده.
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-smoke-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const ep = require.resolve(path.join(ROOT, 'envguard'));
require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
const pp = require.resolve(path.join(ROOT, 'procsafe'));
require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } };
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };
const D = require(path.join(ROOT, 'db'));
const L = require(path.join(ROOT, 'links'));
const TM = require(path.join(ROOT, 'truckmoney'));   // نسخة trip-split: مبنية على مثال محمد (٤٪ · ٧٪ · ٢٪)
const PL = require(path.join(ROOT, 'pricelog'));
const AP = require(path.join(ROOT, 'agentpublish'));

// جداول الوكلاء (بتتعمل في appapi.js وقت تشغيل السيرفر — هنا بنعملها للفحص)
D.db.exec('CREATE TABLE IF NOT EXISTS truck_agents (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, agent TEXT, party TEXT, status TEXT, created_at TEXT, decided_at TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS op_agent (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE, agent TEXT, party TEXT, pct REAL, status TEXT, reason TEXT, created_at TEXT, decided_at TEXT, set_by TEXT)');
// بيانات: وكيل + عربية + نقلة
const now = D.now();
D.db.prepare('INSERT OR IGNORE INTO agents(code,name,status,phone) VALUES(?,?,?,?)').run('AG1', 'وكيل اختبار', 'نشط', '01000000000');
D.db.prepare('INSERT OR IGNORE INTO parties(code,name,type,status) VALUES(?,?,?,?)').run('AG1', 'وكيل اختبار', 'بروكر', 'نشط');
D.db.prepare('INSERT OR IGNORE INTO trucks(code,head_plate,type,supplier,status) VALUES(?,?,?,?,?)').run('TR1', 'ط ص 123', 'تريلا', 'AG1', 'متاحة');
D.db.prepare('INSERT OR IGNORE INTO truck_agents(truck,agent,party,status,created_at) VALUES(?,?,?,?,?)').run('TR1', 'AG1', 'AG1', 'active', now);
(() => {
  const want = { code: 'OP-SMOKE', truck: 'TR1', client_name: 'عميل اختبار', supplier: 'AG1', supplier_name: 'وكيل اختبار', status: 'جاري التنفيذ', start_date: now.slice(0, 10), c_rate: 1000, qty: 10, c_cur: 'EGP', s_cur: 'EGP', s_rate: 800, client: 'AG1', tons: 10, cargo: 'بضاعة', from_place: 'القاهرة', to_place: 'الإسكندرية' };
  const have = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name));
  const cols = Object.keys(want).filter((k) => have.has(k));
  console.log('ops cols used:', cols.join(','));
  D.db.prepare('INSERT OR IGNORE INTO operations(' + cols.join(',') + ') VALUES(' + cols.map(() => '?').join(',') + ')').run(...cols.map((k) => want[k]));
})();
D.db.prepare('INSERT OR REPLACE INTO op_agent(operation,agent,party,pct,status,created_at,set_by) VALUES(?,?,?,?,?,?,?)').run('OP-SMOKE', 'AG1', 'AG1', 2, 'accepted', now, 'test');

const c = require(path.join(ROOT, 'compute')).computeAll();
const o = c.maps.ops.get('OP-SMOKE');
console.log('op:', { client_price: o.client_price, supplier_price: o.supplier_price, margin: o.margin });

const TS = require(path.join(ROOT, 'tripsplit'));
const r2n = (x) => Math.round((+x || 0) * 100) / 100;   // ١ يناير ٢٠٢٧: مقارنة بالقرش في ثوابت التوزيع

// ---------- ٢٨ ديسمبر ٢٠٢٦ (قرار محمد — قاعدة ٨٠/٢/١٨): عربية ٨٠٪ · وكيل ٢٪ · ديزل ١٨٪ من سعر العميل، والإداري فوقهم.
// ---------- المثال المرجعي بعد قرار ٢١ ديسمبر ٢٠٢٦ (٨٠٪ عربية · ١٢٪ إداري · ٥٪ عمولة · ٣٪ وكيل):
//   النسب بتتخصم من السعر (carve-out) مش بتتضاف عليه — فحساب العميل = السعر. ----------
const ex = TS.calc(10000, { admin_fee_pct: 0.04, diesel_margin_pct: 0.18, agent_commission_pct: 0.02 });
ok(ex.client_account === 10400, 'UJ-TRUCK-04 · المثال: حساب العميل ١٠٬٤٠٠ (السعر + ٤٪ إداري فوقه)', ex.client_account);
ok(ex.truck_take === 8000, 'UJ-TRUCK-06 · المثال: المالك ٨٠٪ = ٨٬٠٠٠ (OWNER-NET-80)', ex.truck_take);
ok(ex.agent_commission === 200, 'UJ-TRUCK-05 · المثال: عمولة الوكيل ٢٠٠', ex.agent_commission);
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 285165102): الإداري بند مستقل مش جوّه ديزل ⇒ ديزل = قبل الضريبة − عربية − وكيل − إداري = ١٠٤٠٠ − ٩٣٠٠ − ٢٠٠ − ٤٠٠
  ok(ex.diesel_net === 900, 'UJ-TRUCK-06 · المثال: صافي ديزل = الباقي ٩٠٠ (١٠٬٤٠٠ − ٨٬٠٠٠ − ١٬٣٠٠ تأمين − ٢٠٠)', ex.diesel_net);
// ١ يناير ٢٠٢٧ (أمر main): الأرقام الثابتة اتشالت — البند بقى بيقيس **ثوابت التوزيع** مش رقم محفوظ،
// فمايتكسرش لو النسبة اتغيّرت، وبيفشل لو التوزيع نفسه باظ.
ok(ex.admin_fee === r2n(ex.price * 0.04) && ex.client_account === r2n(ex.price + ex.admin_fee), 'UJ-TRUCK-04 · الإداري = النسبة من السعر وفوق السعر (مش جوّاه)', JSON.stringify({ admin: ex.admin_fee, account: ex.client_account, price: ex.price }));
ok(ex.truck_take === r2n(ex.price * 0.8) && ex.agent_commission === r2n(ex.price * 0.02) && ex.diesel_margin === r2n(ex.price * 0.18), 'UJ-TRUCK-06 · العربية ٨٠٪ · الوكيل ٢٪ · ديزل ١٨٪ من سعر العميل (OWNER-NET-80)', JSON.stringify({ truck: ex.truck_take, agent: ex.agent_commission, diesel: ex.diesel_margin, price: ex.price }));
ok(ex.check === true, 'UJ-TRUCK-06 · الحساب مقفول (عربية + وكيل + ديزل + إداري = اللي العميل بيدفعه قبل الضريبة)', ex.check);

// الافتراضيات من الإعدادات = أرقام محمد
const def = TS.cfg();
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): هامش ديزل ٧٪ مش ٢٠٪ — النسبة الافتراضية في ratedefaults.js
  ok(def.admin_fee_pct === 0.03 && def.agent_commission_pct === 0.02, 'UJ-TRUCK-04 · الافتراضي ٣٪ إداري · ٢٪ وكيل (OWNER-NET-80: ديزل = الباقي)', JSON.stringify(def));
const defCalc = TS.calc(10000);
ok(defCalc.client_account === 10300 && defCalc.truck_take === 8000 && defCalc.agent_commission === 200 && defCalc.diesel_net === 800, 'UJ-TRUCK-06 · نفس المثال من الافتراضيات من غير أي تمرير', JSON.stringify(defCalc));

// تعديل الإعدادات بيغيّر الحساب — ٢٨ ديسمبر ٢٠٢٦ (ADMIN_FEE_SINGLE_PATH): نسبة الإداري ليها مسار واحد بس
//   (`/api/settings/admin-fee`) و`saveCfg` بترفض كتابتها — التيست كان بيكتبها من هناك فكان بيرمي. الكتابة بقت من الإعداد مباشرة.
D.setSetting('admin_fee_pct', 0.05); D.bump();
const s5 = TS.calc(10000);
ok(s5.client_account === 10500 && s5.diesel_net === 1000, 'UJ-TRUCK-04 · الإداري ٥٪: حساب العميل ١٠٥٠٠ وصافي ديزل ١٠٠٠ (الإداري بيزيد نصيب ديزل)', JSON.stringify({ client: s5.client_account, diesel: s5.diesel_net }));
D.setSetting('admin_fee_pct', 0.03); D.bump();

// تعديل على النقلة الواحدة (override) بسبب + سجل
const su = { username: 'owner_test', role: 'admin', name: 'اختبار' };
let threwOv = null; try { TS.setOverride('OP-SMOKE', { diesel_margin_pct: 10 }, su); } catch (e) { threwOv = e.message; }
ok(!!threwOv && /سبب/.test(threwOv), 'UJ-TRUCK-06 · تعديل نسب النقلة من غير سبب مرفوض', threwOv);
TS.setOverride('OP-SMOKE', { diesel_margin_pct: 10, reason: 'منافسة على الخط' }, su);
const ov = TS.resolve('OP-SMOKE');
ok(ov.source === 'trip' && ov.pct.diesel_margin_pct === 0.10, 'UJ-TRUCK-06 · النسبة اتعدلت على النقلة لوحدها', JSON.stringify(ov.pct_text));
const ovc = TS.calc(10000, ov.pct);
// ٢٨ ديسمبر ٢٠٢٦ (285165102): الإداري بند مستقل ⇒ صافي ديزل = ١٠٣٠٠ − ٩٠٠٠ − ٢٠٠ (وكيل) − ٣٠٠ (إداري) = ٨٠٠
ok(ovc.truck_take === 8000 && ovc.diesel_net === 800, 'UJ-TRUCK-06 · الهامش ١٠٪ على النقلة: العربية ٨٬٠٠٠ (٨٠٪ من غير سعر مورد) وصافي ديزل ٨٠٠ (الباقي بعد التأمين والوكيل)', JSON.stringify({ truck: ovc.truck_take, net: ovc.diesel_net }));
const aud = D.db.prepare("SELECT * FROM audit WHERE action='op_split_set' AND code=? ORDER BY id DESC LIMIT 1").get('OP-SMOKE');
ok(!!aud && !!aud.user, 'UJ-TRUCK-06 · التعديل اتسجل في audit بمين وامتى', aud && aud.user);
TS.clearOverride('OP-SMOKE', su);
ok(TS.resolve('OP-SMOKE').source === 'settings', 'UJ-TRUCK-06 · شيل التعديل بيرجّع نسب الإعدادات', TS.resolve('OP-SMOKE').source);


// ١) التخصيص: المالك كامل والعمولة فوق
const sp = L.splitOf(c, o);
const u = { username: 't', role: 'admin', name: 'اختبار' };
// ---------- السطور على شاحنة النقلة ----------
const ln = TM.lines('OP-SMOKE', u);
ok(!!ln && ln.client && ln.agent && ln.profit && ln.split, 'UJ-TRUCK-04 · السطور التلاتة راجعة للإدارة');
ok(ln.split.rows.length === 7 && ln.split.rows.map((x) => x.k).join(',') === 'client_account,base,admin_fee,diesel_margin,agent_commission,truck_take,diesel_net', 'UJ-TRUCK-06 · سطر الحساب الكامل بالسبع سطور بالترتيب', ln.split.rows.map((x) => x.k).join(','));
// ١ يناير ٢٠٢٧ (أمر main): الشاشة = مصدر واحد (TS.linesFor) — البند بيقيس إن الشاشة بتقرا منه، مش رقم محفوظ.
const _C = ln.split && ln.split.calc;
ok(!!_C && ln.client.account === _C.client_account && ln.profit.diesel_net === _C.diesel_net, 'UJ-TRUCK-06 · الشاشة بتحسب من مصدر التوزيع الواحد (SPLIT-SINGLE-SOURCE)', JSON.stringify({ account: ln.client.account, calc_account: _C && _C.client_account, net: ln.profit.diesel_net, calc_net: _C && _C.diesel_net }));
ok(!!_C && ln.agent.amount === _C.agent_commission && ln.agent.amount === r2n(_C.price * (ln.agent.pct / 100)) && !!ln.agent.paid_by, 'UJ-TRUCK-05 · سطر الوكيل = نسبته من سعر العميل، وديزل اللي بتدفعها', JSON.stringify({ pct: ln.agent.pct, amount: ln.agent.amount, price: _C && _C.price }));
ok(!!_C && ln.agent.owner_net === _C.owner_net && ln.agent.owner_net === r2n(_C.truck_take - (_C.owner_insurance || 0)), 'UJ-TRUCK-05 · صافي المالك = نصيبه ناقص تأمينه (مش رقم محفوظ)', JSON.stringify({ owner_net: ln.agent.owner_net, truck: _C && _C.truck_take, ins: _C && _C.owner_insurance }));
const uOps = { username: 'x', role: 'operations' };
const l2 = TM.lines('OP-SMOKE', uOps);
ok(l2.profit === null && l2.hidden.includes('profit') && !!l2.agent, 'UJ-TRUCK-06 · الربحية محجوبة عن الأوبريشن والنولونين ظاهرين', JSON.stringify(l2.hidden));
const uPortal = { username: 'p', role: 'portal' };
ok(TM.canSeeFreight(uPortal) === false, 'UJ-TRUCK-04 · العميل/البوابة ما يشوفش السطور');

// ٣) المرجع لكل مسار ونوع عربية
const r0 = PL.reference({ from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا' });
ok(r0.reference === null && r0.source === null, 'UJ-RT-1 · مفيش بيانات = مفيش مرجع (مش صفر)', JSON.stringify(r0.reference));
PL.add('عميل', 'عرض سعر', { code: 'X1', client: 'AG1', from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 10, trucks_needed: 1, unit: 'للنقلة', currency: 'EGP', truck_type: 'تريلا' }, { party: 'AG1', price: 9000, basis: 'للنقلة', trucks: 1, by: 'test' });
const r1 = PL.reference({ from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا' });
ok(r1.market && r1.market.n === 1 && r1.market.avg === 9000, 'UJ-RT-1 · المرجع من سجل السوق لنفس المسار والنوع', JSON.stringify(r1.market));
const r2v = PL.reference({ from: 'القاهرة', to: 'الإسكندرية', truck: 'جامبو' });
ok(r2v.reference === null, 'UJ-RT-1 · نوع عربية تاني = مفيش مرجع (النوع بيفرّق)', JSON.stringify(r2v.reference));
const mx = PL.matrix({});
ok(mx.cells.length === 1 && mx.cells[0].truck === 'تريلا' && mx.cells[0].truck_price.avg === 9000, 'UJ-RT-1 · المصفوفة فيها خلية مسار × نوع عربية', JSON.stringify(mx.cells[0] && mx.cells[0].truck));

// ٤) النشر على الوكلاء
(() => {
  try {
    D.db.prepare("INSERT OR REPLACE INTO offers(code,client,from_place,to_place,tons,truck_type,status,date,cargo,is_test) VALUES(?,?,?,?,?,?,?,?,?,0)")
      .run('OF1', 'AG1', 'القاهرة', 'الإسكندرية', 30, 'تريلا', 'قيد التسعير', now.slice(0, 10), 'بضاعة');
  } catch (e) { console.log('offer insert: ' + e.message); }
  D.bump();
})();
const q1 = AP.qualifiedFor('AG1', 'تريلا'), q2 = AP.qualifiedFor('AG1', 'جامبو');
ok(q1.qualified === true && q2.qualified === false, 'UJ-PRICE-09 · التأهيل حسب نوع الشاحنة: تريلا أيوه · جامبو لأ', JSON.stringify({ t: q1.qualified, g: q2.qualified }));
const pl = AP.publishList('OF1');
ok(pl.truck_type === 'تريلا' && pl.agents.some((a) => a.agent === 'AG1' && a.qualified), 'UJ-PRICE-09 · قائمة النشر: الوكيل مؤهل لتريلا', JSON.stringify(pl.agents.filter((a) => a.agent === 'AG1')));
const pl2 = (() => { D.db.prepare("UPDATE offers SET truck_type='جامبو' WHERE code='OF1'").run(); D.bump(); const x = AP.publishList('OF1'); D.db.prepare("UPDATE offers SET truck_type='تريلا' WHERE code='OF1'").run(); D.bump(); return x; })();
ok(pl2.agents.some((a) => a.agent === 'AG1' && !a.qualified), 'UJ-PRICE-09 · نفس الوكيل مش مؤهل لجامبو', JSON.stringify(pl2.agents.find((a) => a.agent === 'AG1')));
let threw = null; try { AP.publish({ offer: 'OF1', agents: ['AG1'], note: 'ملاحظة' }, u); } catch (e) { threw = e.message; }
ok(!!threw && /مهلة/.test(threw), 'UJ-PRICE-10 · النشر من غير ساعات مرفوض (مفيش مهلة مخترعة)', threw);
const pub = AP.publish({ offer: 'OF1', agents: ['AG1'], hours: 6, note: 'خط سريع' }, u);
ok(pub.created.length + pub.blocked.length === 1 && pub.hours === 6, 'UJ-PRICE-10 · النشر اتسجل بمهلة ٦ ساعات', JSON.stringify({ created: pub.created.length, blocked: pub.blocked.length }));
const row = AP.list('OF1').rows[0];
ok(row && row.note === 'خط سريع' && row.deadline, 'UJ-PRICE-10 · الملاحظة والمهلة محفوظين على الطلب', JSON.stringify({ note: row && row.note, deadline: row && row.deadline }));
let threw2 = null; try { AP.publish({ offer: 'OF1', agents: ['AG1'], hours: 2 }, u); } catch (e) { threw2 = e.message; }
ok(!!threw2 && /قبل كده/.test(threw2), 'UJ-PRICE-10 · مفيش نشر مكرر لنفس الوكيل على نفس الطلب', threw2);


// ---------- UJ-NT-01 · UJ-I18N-8: قنوات الإشعار + الإشعار بلغتين ----------
try {
  const NT = require(path.join(ROOT, 'notify'));
  D.db.prepare('INSERT OR IGNORE INTO users(id,username,role,active,name) VALUES(?,?,?,?,?)').run(9001, 'notif_test', 'admin', 1, 'اختبار');
  const n = NT.notify([9001], { title: 'نقلة جديدة', body: 'النقلة اتسندت', title_en: 'New trip', body_en: 'Trip assigned', url: '/staff/#/operations', tag: 'nt-test', type: 'trip' });
  ok(n === 1, 'UJ-NT-01 · الإشعار اتسجل في المركز الداخلي للمستخدم', n);
  const row = D.db.prepare('SELECT * FROM notifications WHERE user_id=9001 ORDER BY id DESC LIMIT 1').get();
  ok(!!row && row.title === 'نقلة جديدة' && row.body === 'النقلة اتسندت', 'UJ-I18N-8 · العربي محفوظ في title/body', row && row.title);
  ok(!!row && row.title_en === 'New trip' && row.body_en === 'Trip assigned', 'UJ-I18N-8 · الإنجليزي محفوظ في title_en/body_en', row && row.title_en);
  // قناة واتساب: مقفولة = مفيش صف في الطابور (مفيش إرسال من غير مزوّد)
  const before = D.db.prepare('SELECT COUNT(*) c FROM notif_wa_outbox').get().c;
  NT.notify([9001], { title: 'تاني', body: 'رسالة', tag: 'nt-test2' });
  const after = D.db.prepare('SELECT COUNT(*) c FROM notif_wa_outbox').get().c;
  ok(after === before, 'UJ-NT-01 · قناة واتساب مقفولة افتراضيًا = مفيش صف طابور', before + '→' + after);
  const chans = { in_app: true, push: true, fcm: typeof NT.fcm === 'object' || typeof NT.fcm === 'function', whatsapp: typeof NT.waEnqueue === 'function' && typeof NT.waFlush === 'function' };
  ok(chans.in_app && chans.push && chans.fcm && chans.whatsapp, 'UJ-NT-01 · الأربع قنوات موجودة (داخلي · ويب-پوش · FCM · واتساب)', JSON.stringify(chans));
} catch (e) { ok(false, 'UJ-NT-01 · الإشعارات اشتغلت', e.message); }

// ---------- UJ-SCORE-01-3 · UJ-SCORE-01-4: الحساب والتحديث التلقائي ----------
try {
  const DS = require(path.join(ROOT, 'docscore'));
  D.db.prepare("INSERT OR REPLACE INTO trucks(code,head_plate,type,status,is_test) VALUES(?,?,?,?,0)").run('TR-SC', 'ط س 999', 'تريلا', 'متاحة');
  const s0 = DS.compute('trucks', 'TR-SC');
  ok(!!s0 && s0.score === 0 && s0.required_total > 0, 'UJ-SCORE-01-3 · النسبة بتتحسب من الأوزان (عربية فاضية = ٠)', s0 && s0.score);
  ok(!!s0 && Array.isArray(s0.items) && s0.items.every((i) => typeof i.w === 'number' && i.w > 0), 'UJ-SCORE-01-3 · كل بند في الحساب له وزن من الإعدادات', s0 && s0.items.length);
  const insW = s0.items.find((i) => i.k === 'insurance').w;
  const a = D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,stored,created_at) VALUES(?,?,?,?,?,?)').run('trucks', 'TR-SC', 'التأمين', 'تأمين.pdf', 'x.pdf', D.now());
  DS.approve({ entity: 'trucks', code: 'TR-SC', kind: 'التأمين', attachment_id: Number(a.lastInsertRowid), by: 'test', expires_at: null });
  const s1 = DS.compute('trucks', 'TR-SC');
  ok(s1.score > s0.score && s1.score === insW, 'UJ-SCORE-01-4 · النسبة اتحدثت لوحدها بعد الاعتماد (من غير أي تخزين)', s0.score + '→' + s1.score);
  const a2 = D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,stored,created_at) VALUES(?,?,?,?,?,?)').run('trucks', 'TR-SC', 'رخصة عربية', 'رخصة.pdf', 'y.pdf', D.now());
  DS.approve({ entity: 'trucks', code: 'TR-SC', kind: 'رخصة عربية', attachment_id: Number(a2.lastInsertRowid), by: 'test', expires_at: '2020-01-01' });
  const s2 = DS.compute('trucks', 'TR-SC');
  ok(s2.items.find((i) => i.k === 'truck_licence').state === 'expired', 'UJ-SCORE-01-4 · المستند المنتهي بيتحسب منتهي لوحده (تاريخ في الماضي)', s2.items.find((i) => i.k === 'truck_licence').state);
} catch (e) { ok(false, 'UJ-SCORE-01-3 · الحساب اشتغل', e.message); }

// ---------- UJ-AI-3 · UJ-AI-6: المساعد لكل دور + الصلاحيات ----------
try {
  const AS = require(path.join(ROOT, 'assist'));
  const noPerm = { can: () => false, fin: false, finance: false, mgr: false, rows: () => [], u: { role: 'portal' }, mineSales: () => true, c: { R: {}, today: '2026-12-21' } };
  const mPortal = AS.menu(noPerm);
  const pIds = ((mPortal && mPortal.questions) || []).map((x) => x.id);
  ok(pIds.length > 0 && pIds.every((id) => String(id).startsWith('p_')), 'UJ-AI-6 · العميل بيشوف أسئلته بس (مفيش سؤال موظفين ولا مالية)', pIds.join(','));
  const ops = { can: (e) => e === 'operations' || e === 'trucks', fin: false, finance: false, mgr: false, rows: () => [], u: { role: 'operations' }, mineSales: () => true, today: '2026-12-21', c: require(path.join(ROOT, 'compute')).computeAll() };
  const mOps = AS.menu(ops);
  const ids = ((mOps && mOps.questions) || []).map((x) => x.id);
  ok(ids.includes('ops_active'), 'UJ-AI-3 · الأوبريشن بيشوف أسئلة قسمه', ids.slice(0, 5).join(','));
  ok(!ids.includes('overdue_clients') && !ids.includes('balances'), 'UJ-AI-6 · الأوبريشن ما بيشوفش أسئلة الحسابات', ids.filter((x) => /overdue|balances/.test(x)).join(','));
  const ans = AS.answer(ops, 'overdue_clients');
  ok(ans === null, 'UJ-AI-6 · سؤال بره صلاحية الدور ما بيتجاوبش (answer = null)', JSON.stringify(ans));
  const fin = Object.assign({}, ops, { fin: true, can: () => true });
  const fIds = ((AS.menu(fin).questions) || []).map((x) => x.id);
  ok(fIds.length > ids.length, 'UJ-AI-3 · كل دور بياخد عدّاد أسئلة مختلف بحسب صلاحياته', ids.length + ' vs ' + fIds.length);
} catch (e) { ok(false, 'UJ-AI-3 · المساعد اشتغل', e.message); }

console.log('\n' + (fail ? 'FAILED' : 'ALL OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
