'use strict';
// test/custody-wp13.test.cjs — WP-13 «العهدة في التحميل: مكان ووقت وإقرارات»
// بيشتغل على قاعدة فاضية في .testdata (زي باقي اختبارات .test.cjs)، ومش بيلمس test ولا prod.
// ---------------------------------------------------------------------------
// مصدر القرار (٧): محمد، ٢٨ ديسمبر ٢٠٢٦، عبر main — «إلكتروني في التطبيق هو الأساس، والورقي متاح
// بس لما العميل يطلبه». يعني: (١) إعداد مسار الإقرار مابقاش بيقفل الإقرار الإلكتروني،
// (٢) الإقرار الورقي مابقاش بديل دائم — لازم طلب ورقي مسجّل من العميل الأول (custody_paper_requests)،
// (٣) القرار مابقاش «معلّق» ولا المسار «مؤقت». التست ده اتحدّث على القاعدة دي بتاريخ ٢٨ ديسمبر ٢٠٢٦.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert');

const DIR = process.env.CUSTODYTEST_DIR || require('./_drill').mk('custodywp13-');   // 2026-12-21: دريل تحت شجرة التيست — المسار القديم .testdata كان بيوقع حارس البيئة جوه البوابة
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

// بديل حارس البيئة (نفس أسلوب money-gates.test.cjs): القاعدة هنا .testdata/app.db اللي بتتعمل من الصفر.
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const M = require('../meta');
const CF = require('../custodyflow');
require('../driver-stage-events').ensureSchema(D.db);   // جدول أحداث مراحل السواق (بيتعمل عند تشغيل السيرفر)

const U = {
  ops: { username: 'ops1', role: 'operations', name: 'موظف تشغيل', id: 11 },
  acc: { username: 'acc1', role: 'accountant', name: 'محاسب', id: 12 },
  sales: { username: 'sales1', role: 'sales', name: 'مبيعات', id: 13 },
  admin: { username: 'admin1', role: 'admin', name: 'أدمن', id: 14 },
  client: { username: 'client1', role: 'portal', name: 'عميل', id: 15, party: 'PT-1' },
};

const results = [];
function ok(name, cond, extra) { results.push({ name, pass: !!cond }); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + (extra || ''))); }

function set(k, v) { if (D.setSetting) return D.setSetting(k, v); D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)); }   // 2026-12-21: الكتابة الخام كانت بتسيب كاش الإعدادات قديم فـCF.cfg بيرجع القيمة القديمة
// ٣١ ديسمبر ٢٠٢٦ (custody-wp13): الحارس بيمنع إقرار تاني ساري على نفس النقلة والطرف — وده سلوك صح.
// الفحص هنا عن الإعدادات/الشروط مش عن التكرار، فبنفضّي الإقرار السابق بنفس علامة الحارس (void=1)
// قبل كل محاولة. الحارس نفسه ما اتلمسش — الفيكستشر بس هو اللي اتظبط.
const ackFresh = () => { try { CF.voidAck('OP-1', 'client', { reason: 'استبدال بإقرار أحدث (فحص)', by_user: 'qa' }); } catch (e) { } };
function del(k) { D.db.prepare('DELETE FROM settings WHERE k=?').run(k); }
function resetCfg() { ['custody_client_ack_mode', 'custody_client_ack_signer', 'custody_client_ack_gate', 'custody_client_ack_decided'].forEach(del); }

// ---- بيانات: عميل + سائق + شاحنة + نقلة على مرحلة «الوصول للتحميل» ----
function seed() {
  const t = D.now();
  D.db.prepare("INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)").run('PT-1', 'عميل تجريبي', 'عميل مباشر', 'نشط', t);
  D.db.prepare("INSERT INTO drivers(code,name,status,created_at) VALUES(?,?,?,?)").run('DR-1', 'سائق تجريبي', 'نشط', t);
  D.db.prepare("INSERT INTO trucks(code,head_plate,status,created_at) VALUES(?,?,?,?)").run('TR-1', '١٢٣ تجريبي', 'في عملية', t);
  D.db.prepare("INSERT INTO places(code,name,kind,lat,lng,created_at) VALUES(?,?,?,?,?,?)").run('PL-1', 'مخزن العبور', 'مخزن', 30.21, 31.51, t);
  D.db.prepare("INSERT INTO operations(code,status,driver,truck,start_date,has_custody,from_place_id,created_at) VALUES(?,?,?,?,?,?,?,?)")
    .run('OP-1', 'تم التحميل', 'DR-1', 'TR-1', D.now().slice(0, 10), 'نعم', 'PL-1', t);
  D.db.prepare("INSERT INTO operations(code,status,driver,truck,start_date,has_custody,created_at) VALUES(?,?,?,?,?,?,?)")
    .run('OP-2', 'جاري التنفيذ', 'DR-1', 'TR-1', D.now().slice(0, 10), 'لا', t);
  // حدث «الوصول للتحميل» من تطبيق السواق + مرحلة ٧ في سجل المراحل (بإحداثيات)
  D.db.prepare("INSERT INTO driver_stage_events(client_event_id,trip_code,stage,kind,action,captured_at,received_at,actor) VALUES(?,?,?,?,?,?,?,?)")
    .run('ev-1', 'OP-1', 'arrive_load', 'stage', 'tap', '2026-12-20T06:15:00.000Z', D.now(), 'driver1');
  D.db.prepare("INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,lat,lng) VALUES(?,?,?,?,?,?,?,?)")
    .run('OP-1', 7, '2026-12-20T06:15:00.000Z', D.now(), 'driver1', 'driver', 30.2, 31.5);
  D.db.prepare("INSERT INTO custody(code,date,operation,side,amount,created_at) VALUES(?,?,?,?,?,?)")
    .run('CU-1', D.now().slice(0, 10), 'OP-1', 'العميل والمورد', 5000, t);
}

function gateOf(code) { return CF.gate(code); }
function cond(g, key) { return (g.conditions || []).find((x) => x.key === key) || {}; }

(async () => {
  console.log('== البنية: مكان ووقت العهدة + التفويض على سجل العهدة ==');
  seed();
  const fields = M.entities.custody.fields.map((f) => f.k);
  ok('حقول سجل العهدة فيها custody_place و custody_at', fields.includes('custody_place') && fields.includes('custody_at'));
  ok('حقول التفويض (اسم/صفة/وقت/مستند) موجودة', ['delegate_name', 'delegate_role', 'delegate_at', 'delegate_doc'].every((k) => fields.includes(k)));
  const cols = new Set(D.db.prepare('PRAGMA table_info("custody")').all().map((r) => r.name));
  ok('الأعمدة اتعملت في القاعدة نفسها', ['custody_place', 'custody_at', 'delegate_name', 'delegate_role', 'delegate_at'].every((k) => cols.has(k)));
  const ackCols = new Set(D.db.prepare('PRAGMA table_info("custody_acks")').all().map((r) => r.name));
  ok('جدول إقرارات العهدة موجود', ['operation', 'party', 'mode', 'signer_kind', 'at', 'doc_no', 'void'].every((k) => ackCols.has(k)));

  console.log('== بند ١: مكان ووقت العهدة مربوطين بمرحلة الوصول للتحميل ==');
  const arr = CF.arrival('OP-1');
  ok('وقت الوصول للتحميل اتقرا من حدث السواق', String(arr.at || '').startsWith('2026-12-20T06:15'), arr.at);
  ok('إحداثيات الوصول اتقرت من سجل المراحل', arr.lat === 30.2 && arr.lng === 31.5, JSON.stringify(arr));
  const sync = CF.sync('OP-1');
  const cu = CF.custodyRows('OP-1')[0];
  ok('التعبئة التلقائية كتبت الوقت على سجل العهدة', String(cu.custody_at || '').startsWith('2026-12-20T06:15'), cu.custody_at);
  ok('التعبئة التلقائية كتبت المكان على سجل العهدة', String(cu.custody_place || '') === 'مخزن العبور', cu.custody_place);
  ok('مصدر المكان والوقت مسجّل', /الوصول للتحميل|مراحل/.test(String(cu.custody_place_source || '')), cu.custody_place_source);
  ok('التعبئة ما بتكتبش فوق قيمة مسجلة بإيد', (() => { D.db.prepare("UPDATE custody SET custody_place='مخزن العميل — ٦ أكتوبر' WHERE code='CU-1'").run(); CF.sync('OP-1'); return CF.custodyRows('OP-1')[0].custody_place === 'مخزن العميل — ٦ أكتوبر'; })());

  console.log('== بوابة التحرك: خمسة شروط ==');
  resetCfg();
  let g = gateOf('OP-1');
  ok('النقلة اللي عليها عهدة: البوابة مطلوبة', g.required === true);
  ok('عدد الشروط خمسة', (g.conditions || []).length === 5, String((g.conditions || []).length));
  ok('الشرط الخامس اسمه إقرار العميل', cond(g, 'client_ack').label.includes('إقرار العميل'));
  ok('سجل العهدة ✔', cond(g, 'custody_record').ok === true);
  ok('مكان ووقت العهدة ✔', cond(g, 'place_time').ok === true);
  ok('إقرار السواق لسه ✗', cond(g, 'driver_ack').ok === false);
  ok('البوابة مقفولة على إقرار السواق الأول', g.ok === false && /إقرار السواق/.test(g.blocked.join(' ')), g.blocked.join(' · '));
  ok('النقلة اللي مفيهاش عهدة البوابة مش مطلوبة', gateOf('OP-2').required === false && gateOf('OP-2').ok === true);

  console.log('== بند ٢: إقرار السواق والإقرار العميل ==');
  CF.recordDriverAck('OP-1', { stage: 'قبل التحرك', by_user: 'driver1', at: '2026-12-20T06:40:00.000Z' });
  g = gateOf('OP-1');
  ok('إقرار السواق بقى ✔', cond(g, 'driver_ack').ok === true);
  ok('العميل لسه ✗ والبوابة مقفولة عليه', cond(g, 'client_ack').ok === false && /إقرار العميل/.test(g.blocked.join(' ')), g.blocked.join(' · '));
  const cack = CF.recordClientAck('OP-1', { mode: 'electronic', signer_kind: 'client', signer_name: 'أحمد — مدير المشتريات', by_user: 'client1', ip: '10.0.0.5' });
  ok('إقرار العميل الإلكتروني اتسجل', !!cack.id && cack.party === 'client');
  g = gateOf('OP-1');
  ok('بوابة التحرك من التحميل اتفتحت بالشروط الخمسة', g.ok === true, g.blocked.join(' · '));
  ok('إقرار العميل في العرض للطرفين', (() => { const s = CF.summary('OP-1'); return s.client_ack && s.client_ack.signer_name === 'أحمد — مدير المشتريات' && s.driver_ack && !!s.driver_ack.at; })());

  console.log('== القرار ٧ (محمد ٢٨ ديسمبر ٢٠٢٦ عبر main): إلكتروني في التطبيق هو الأساس، والورقي بطلب العميل بس ==');
  let c = CF.cfg();
  ok('القرار متقرر ومش «مؤقت»', c.decided === true && c.temporary === false && c.pending_decision === null, JSON.stringify({ decided: c.decided, temporary: c.temporary }));
  ok('نص القرار متسجل في العرض', !!c.decision && /إلكتروني/.test(c.decision.text) && /يطلبه/.test(c.decision.text), c.decision);
  set('custody_client_ack_mode', 'paper');
ackFresh(); let threw = null; try { CF.recordClientAck('OP-1', { mode: 'electronic', signer_kind: 'client', signer_name: 'حد' }); } catch (e) { threw = e.message; }
  ok('الإقرار الإلكتروني مابقاش بيتقفل بإعداد المسار (الورقي مش شرط)', !threw, threw);
ackFresh(); threw = null; try { CF.recordClientAck('OP-1', { mode: 'paper', signer_kind: 'client', signer_name: 'أحمد' }); } catch (e) { threw = e.message; }
  ok('الإقرار الورقي من غير مستند مرفوض', !!threw && /مستند|يطلبه/.test(threw), threw);
ackFresh(); threw = null; try { CF.recordClientAck('OP-1', { mode: 'paper', signer_kind: 'client', signer_name: 'أحمد', signer_role: 'مدير', doc_no: 'PAP-2026-77', by_user: 'ops1' }); } catch (e) { threw = e.message; }
  ok('الورقي من غير طلب مسجّل من العميل مرفوض (مابقاش بديل دائم)', !!threw && /يطلبه/.test(threw), threw);
  CF.requestPaper('OP-1', { requested_by: 'أحمد — المشتريات', user: 'client1', source: 'client-app' });
ackFresh(); const pack = CF.recordClientAck('OP-1', { mode: 'paper', signer_kind: 'client', signer_name: 'أحمد', signer_role: 'مدير', doc_no: 'PAP-2026-77', by_user: 'ops1' });
  ok('الورقي بعد طلب العميل وبرقم المستند اتسجل', pack.mode === 'paper' && pack.doc_no === 'PAP-2026-77');
  ok('البوابة مفتوحة على الورقي المطلوب', gateOf('OP-1').ok === true);
  set('custody_client_ack_mode', 'both');
  ok('إعداد «الاتنين» مابيغيّرش القاعدة: الورقي لسه بطلب', gateOf('OP-1').ok === true && CF.cfg().mode === 'both');

  console.log('== بند ٣: تفويض بالنيابة ==');
  resetCfg(); set('custody_client_ack_signer', 'delegate');
ackFresh(); threw = null; try { CF.recordClientAck('OP-1', { mode: 'electronic', signer_kind: 'client', signer_name: 'أحمد' }); } catch (e) { threw = e.message; }
  ok('لما الإعداد «المفوَّض بس» إقرار العميل نفسه مرفوض', !!threw && /المفوَّض/.test(threw), threw);
ackFresh(); const dack = CF.recordClientAck('OP-1', { mode: 'electronic', signer_kind: 'delegate', signer_name: 'منى', signer_role: 'محاسبة العميل' });
  ok('إقرار المفوَّض اتسجل', dack.signer_kind === 'delegate');
  g = gateOf('OP-1');
  ok('من غير تفويض مكتوب: الشرط الرابع ✗', cond(g, 'delegation').ok === false, JSON.stringify(cond(g, 'delegation')));
  ok('البوابة مقفولة على التفويض', g.ok === false);
  const dg = CF.recordDelegation('OP-1', { name: 'منى', role: 'محاسبة العميل', at: '2026-12-19T09:00:00.000Z', doc: 'POA-2026-5', by_user: 'ops1' });
  ok('التفويض اتسجل بالاسم والصفة والوقت', dg.name === 'منى' && dg.role === 'محاسبة العميل' && !!dg.at);
  g = gateOf('OP-1');
  ok('بعد التفويض الشرط الرابع ✔ والبوابة مفتوحة', cond(g, 'delegation').ok === true && g.ok === true, g.blocked.join(' · '));

  console.log('== الشرط الخامس قابل للإيقاف من الإعدادات (من غير كود) ==');
  set('custody_client_ack_gate', false);
  ok('إيقاف الشرط الخامس بيفتح البوابة', gateOf('OP-1').ok === true);
  ok('الشرط الخامس بيظهر «متوقف» في العرض', (() => { const s = CF.summary('OP-1'); const x = (s.gate.conditions || [])[4]; return x && x.disabled === true; })());
  set('custody_client_ack_gate', true);

  console.log('== إلغاء الإقرار بيرجّع البوابة تقفل (مفيش حذف) ==');
  CF.voidAck('OP-1', 'client', { reason: 'توقيع غلط على مستند تاني', by_user: 'admin1' });
  ok('بعد إلغاء إقرار العميل البوابة قفلت', gateOf('OP-1').ok === false && /إقرار العميل/.test(gateOf('OP-1').blocked.join(' ')));
  const hist = D.db.prepare("SELECT COUNT(*) c FROM custody_acks WHERE operation='OP-1' AND party='client'").get().c;
  ok('الإقرار القديم فضل في الجدول كسجل (مفيش حذف)', hist >= 2, String(hist));

  console.log('== الصلاحيات على المسارات ==');
  const mk = (code, dflt) => (m) => { const e = new Error(m || dflt); e.status = code; throw e; };
  async function callRoute(p, method, u, body) {
    const res = { status: null, payload: null };
    const send = (r, code, payload) => { res.status = code; res.payload = payload; };
    const req = { url: '/api/' + p.join('/'), method, headers: {} };
    try { const handled = await CF.route({ req, res, p, method, u, send, readBody: async () => body || {}, bad: mk(400, 'bad'), nf: mk(404, 'nf'), forbid: mk(403, 'forbid') }); return { handled, status: res.status, payload: res.payload, error: null }; }
    catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message }; }
  }
  set('custody_client_ack_mode', 'both'); set('custody_client_ack_signer', 'either');   // الاتنين مسموحين: اختبار الصلاحيات مش اختبار المسار
  let r = await callRoute(['custody', 'OP-1', 'client-ack'], 'POST', U.sales, { signer_name: 'حد', doc_no: 'X-1' });
  ok('المبيعات ميعملهاش إقرار عهدة (403)', r.status === 403, 'status=' + r.status);
  r = await callRoute(['custody', 'OP-1', 'client-ack'], 'POST', U.ops, { signer_name: 'أحمد', signer_role: 'مدير', doc_no: 'PAP-2026-78' });
  ok('الأوبريشن بيسجّل الإقرار الورقي (200)', r.status === 200 && r.payload && r.payload.ok === true, JSON.stringify(r.payload || r.error));
  r = await callRoute(['custody', 'OP-1', 'delegation'], 'POST', U.acc, { name: 'منى', role: 'محاسبة العميل' });
  ok('الحسابات بتسجّل التفويض (200)', r.status === 200 && r.payload && r.payload.delegation, JSON.stringify(r.payload || r.error));
  r = await callRoute(['operations', 'OP-1', 'custody-state'], 'GET', U.ops);
  ok('حالة العهدة بتترجع للستاف (200)', r.status === 200 && r.payload && r.payload.gate && r.payload.gate.required === true, 'status=' + r.status);
  r = await callRoute(['operations', 'OP-1', 'custody-state'], 'GET', { username: 'x', role: 'driver' });
  ok('السواق ميشوفش مسار الستاف (403)', r.status === 403, 'status=' + r.status);
  r = await callRoute(['custody', 'OP-1', 'client-ack'], 'DELETE', U.ops, { reason: 'سبب تجريبي' });
  ok('إلغاء الإقرار للإدارة فقط (403 للأوبريشن)', r.status === 403, 'status=' + r.status);
  r = await callRoute(['custody', 'OP-1', 'client-ack'], 'DELETE', U.admin, { reason: 'سبب تجريبي للإلغاء' });
  ok('الأدمن بيلغي الإقرار (200)', r.status === 200 && r.payload && r.payload.ok === true, JSON.stringify(r.payload || r.error));

  console.log('== الربط في المسارات الفعلية (إثبات ملف:سطر) ==');
  const repo = path.join(__dirname, '..');
  const drv = fs.readFileSync(path.join(repo, 'driver.js'), 'utf8');
  const stg = fs.readFileSync(path.join(repo, 'stages.js'), 'utf8');
  const por = fs.readFileSync(path.join(repo, 'portal.js'), 'utf8');
  const srv = fs.readFileSync(path.join(repo, 'server.js'), 'utf8');
  const app = fs.readFileSync(path.join(repo, 'public', 'app.js'), 'utf8');
  // 2026-12-22 (الدمج): الفرع زاد حاجز إقرار العهدة (custodyack.bothOk) جوه نفس بلوك «في الطريق» وقبل بوابة CF.gate.
  // الحماية زادت مش قلت — فالافتراض القديم (إن النداء جاي مباشرة بعد القوس) بقى غلط ومش بيقيس السلوك.
  // التوقع الجديد: تلات تأكيدات منفصلة على نفس البلوك، مش مسافة بين نصين.
  const blockOf = (src, marker) => {
    const at = src.indexOf(marker);
    if (at < 0) return null;
    const open = src.indexOf('{', at);
    if (open < 0) return null;
    let depth = 0;
    for (let i = open; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(open, i + 1); }
    }
    return null;
  };
  const trip = blockOf(drv, "to === 'في الطريق'");
  const gIdx = trip ? trip.search(/CF\.gate\s*\(/) : -1;
  const bIdx = trip ? trip.search(/\.bothOk\s*\(/) : -1;
  ok('driver.js: بلوك «في الطريق» موجود', !!trip);
  ok('driver.js: CF.gate بتتنادى جوّه بلوك «في الطريق»', gIdx >= 0);
  ok('driver.js: فحص إقرار العهدة (bothOk) موجود وقبل البوابة', bIdx >= 0 && gIdx >= 0 && bIdx < gIdx);
  ok('driver.js: نداء CF.gate(cur.code) نفسه لسه موجود', /CF\.gate\(\s*cur\.code\s*\)/.test(drv));
  ok('driver.js بيسجل إقرار السواق في custody_acks', /CF\.recordDriverAck\(/.test(drv));
  ok('stages.js بيحرس مرحلة التحرك للتسليم (١٠) بنفس البوابة', /NUM\.MOVE_UNLOAD\)\s*\{\s*const _g = require\('\.\/custodyflow'\)\.gate/.test(stg));
  ok('portal.js بيعرض حالة العهدة للعميل وبيستقبل إقراره', /custody_state/.test(por) && /custody-ack/.test(por));
  ok('server.js بيحمّل مسارات custodyflow', /require\('\.\/custodyflow'\)\.route/.test(srv));
  ok('شاشة النقلة بتعرض حالة العهدة والإقرارات', /tripCustodyAckPanel/.test(app));
  ok('الإعدادات فيها كارت مسار إقرار العميل', /custodyAckCard/.test(app));

  const pass = results.filter((x) => x.pass).length, fail = results.length - pass;
  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
