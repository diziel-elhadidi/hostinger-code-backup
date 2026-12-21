'use strict';
// ============================================================================
// بند ٢٢٤ · UJ-RP-11 — «تقرير إثبات التسليم»
//   المطلوب: تقرير PDF/صفحة قابلة للطباعة بيثبت التسليم: النقلة · العميل · السواق ·
//   العربية · وقت التحميل ووقت التفريغ · توقيع/تأكيد العميل · صور التسليم لو موجودة ·
//   وكود تحقق زي البوليصة. الوحدة هي الرحلة.
// التشغيل: node test/224-pod-report.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const throws = (fn, re, label) => { try { fn(); ok(false, label, 'ما رفضش'); } catch (e) { ok(re ? re.test(String(e.message)) : true, label, e.message); } };

const DIR = path.join(os.homedir(), '.dz-test-224');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
const ROOT = path.join(__dirname, '..');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const POD = require('../podreport');
const PP = require('../podpolicy');
const DSE = require('../driver-stage-events');
const SERVER = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const PUBLIC = fs.readFileSync(path.join(ROOT, 'public', 'pod-verify.html'), 'utf8');

DSE.ensureSchema(D.db);

const OPS = { username: 'ops1', role: 'operations' };
const SALES = { username: 'sal1', role: 'sales' };
const ACC = { username: 'acc1', role: 'accountant' };

// ---- تهيئة: طرف + عربية + سواق + عرض + نقلة مسلّمة ----
D.db.prepare("INSERT INTO parties(code,name,type) VALUES('CD-224','شركة النور','عميل مباشر')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status) VALUES('TR-224','ط ب س 1234','متاحة')").run();
D.db.prepare("INSERT INTO drivers(code,name,status) VALUES('DR-224','سيد علي','نشط')").run();
D.db.prepare("INSERT INTO offers(code,client,from_place,to_place,cargo,status,date) VALUES('OF-224','CD-224','القاهرة','الإسكندرية','حديد','تم الاتفاق','2026-12-19')").run();
D.db.prepare("INSERT INTO operations(code,offer,start_date,status,truck,driver,cargo,tons,delivery_date) VALUES('OP-224-1','OF-224','2026-12-19','تم التسليم','TR-224','DR-224','حديد',28,'2026-12-20')").run();
// نقلة تانية مسلّمة من غير تأكيد عميل — عشان فحص «الناقص»
D.db.prepare("INSERT INTO operations(code,offer,start_date,status,truck,driver,cargo,tons,delivery_date) VALUES('OP-224-2','OF-224','2026-12-19','تم التسليم','TR-224','DR-224','حديد',28,'2026-12-20')").run();
// نقلة لسه في الطريق
D.db.prepare("INSERT INTO operations(code,offer,start_date,status,truck,driver,cargo,tons) VALUES('OP-224-3','OF-224','2026-12-20','في الطريق','TR-224','DR-224','حديد',28)").run();

// أحداث مراحل السواق: تحميل وتفريغ
const ev = (id, op, stage, at) => D.db.prepare("INSERT INTO driver_stage_events(client_event_id,trip_code,stage,kind,action,captured_at,received_at) VALUES(?,?,?,'stage','tap',?,?)").run(id, op, stage, at, at);
ev('e224-1', 'OP-224-1', 'load_start', '2026-12-19T07:10:00.000Z');
ev('e224-2', 'OP-224-1', 'load_end', '2026-12-19T09:40:00.000Z');
ev('e224-3', 'OP-224-1', 'arrive_drop', '2026-12-19T16:05:00.000Z');
ev('e224-4', 'OP-224-1', 'unload_start', '2026-12-19T16:30:00.000Z');
ev('e224-5', 'OP-224-1', 'unload_end', '2026-12-19T18:20:00.000Z');
// صورة تفريغ من تطبيق السواق
D.db.prepare("INSERT INTO driver_stage_events(client_event_id,trip_code,stage,kind,action,captured_at,received_at,payload_json) VALUES('e224-p1','OP-224-1','unload_end','photo','upload','2026-12-19T18:22:00.000Z','2026-12-19T18:22:05.000Z','{\"slot\":\"cargo\",\"name\":\"تفريغ-1.jpg\"}')").run();
// توقيع العميل (نفس شكل إثباتات podpolicy)
D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('operations','OP-224-1',?,'توقيع عميل','image/svg+xml',120,'<svg xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M0 0\"/></svg>','توقيع المستلم على شاشة السواق','2026-12-19T18:25:00.000Z','drv1')").run(PP.ALT_SIGN);

// ===== ١) الجاهزية: كل الحقول المطلوبة موجودة =====
const b = POD.build('OP-224-1');
ok(b.operation === 'OP-224-1' && b.client.name === 'شركة النور', 'التقرير بيجيب العميل من النقلة', b.client);
ok(b.driver.name === 'سيد علي' && b.truck.plate === 'ط ب س 1234', 'التقرير بيجيب السواق والعربية', b.driver);
ok(b.times.load_start_at === '2026-12-19T07:10:00.000Z' && b.times.unload_end_at === '2026-12-19T18:20:00.000Z', 'وقت التحميل ووقت التفريغ من أحداث السواق', b.times);
ok(b.confirmations.length === 1 && /توقيع/.test(b.confirmations[0].kind), 'تأكيد/توقيع العميل موجود');
ok(b.photos.length >= 1, 'صور التسليم موجودة', b.photos.length);
ok(b.ready === true && b.missing.length === 0, 'النقلة جاهزة لإصدار التقرير');

// ===== ٢) الناقص بيتمنع (مفيش اختلاق) =====
const b2 = POD.build('OP-224-2');
ok(b2.ready === false && b2.missing.some((m) => /تأكيد\/توقيع العميل/.test(m)), 'من غير توقيع العميل → ناقص', b2.missing);
ok(b2.times.load_start_at === '2026-12-19' && b2.times.unload_end_at === '2026-12-20', 'من غير أوقات المراحل → الأوقات من سجل النقلة (مش ناقصة)', b2.times);
ok(!b2.missing.some((m) => /وقت التحميل|وقت التفريغ/.test(m)), 'الأوقات الاحتياطية مابتعملش تنبيه ناقص');
// نقلة من غير أي وقت ولا تاريخ تسليم: الخانة تفضل «—» وتظهر تنبيه
D.db.prepare("INSERT INTO operations(code,offer,start_date,status,truck,driver,cargo,tons) VALUES('OP-224-5','OF-224','','تم التسليم','TR-224','DR-224','حديد',28)").run();
D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('operations','OP-224-5',?,'كود عميل','text/plain',4,'','كود قاله العميل','2026-12-20T10:00:00.000Z','drv1')").run(PP.ALT_CODE);
const b5 = POD.build('OP-224-5');
ok(b5.times.unload_end_at === null && b5.warnings.some((m) => /وقت التفريغ غير مسجل/.test(m)), 'من غير أي وقت: تنبيه صريح والوقت «—»', b5.warnings);
ok(b5.ready === true, 'التنبيه مايمنعش الإصدار (النقلة مسلّمة وفيها تأكيد)');
throws(() => POD.issue(OPS, 'OP-224-2'), /استثناء/, 'من غير تأكيد عميل الإصدار بيطلب استثناء مكتوب');
throws(() => POD.issue(OPS, 'OP-224-2', { exception_reason: 'قصير' }), /١٠ أحرف/, 'استثناء بلا سبب واضح مرفوض');
const b3 = POD.build('OP-224-3');
ok(b3.ready === false && b3.blockers.some((m) => /بعد التسليم/.test(m)), 'نقلة لسه في الطريق → التقرير بعد التسليم', b3.blockers);
throws(() => POD.issue(OPS, 'OP-224-3', { exception_reason: 'حالة النقلة مش مسلّمة خلاص' }), /بعد التسليم/, 'الاستثناء مايفتحش تقرير لنقلة مش مسلّمة');

// ===== ٢ب) نقلة قديمة: مفيش أحداث سواق — الأوقات بترجع لسجل النقلة (احتياطي) =====
D.db.prepare("INSERT INTO operations(code,offer,start_date,status,truck,driver,cargo,tons,delivery_date) VALUES('OP-224-4','OF-224','2026-11-01','تم التسليم','TR-224','DR-224','حديد',28,'2026-11-03')").run();
D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('operations','OP-224-4',?,'كود عميل','text/plain',4,'','كود قاله العميل للسواق','2026-11-03T10:00:00.000Z','drv1')").run(PP.ALT_CODE);
const b4 = POD.build('OP-224-4');
ok(b4.ready === true, 'نقلة قديمة من غير أحداث سواق: التقرير يتصدر', b4.blockers);
ok(b4.times.unload_end_at === '2026-11-03' && b4.time_sources.unload_end_at === 'date', 'وقت التفريغ بيرجع لتاريخ التسليم ومعلّم إن مصدره تاريخ', b4.time_sources);
ok(b4.times.load_start_at === '2026-11-01' && b4.time_sources.load_start_at === 'date', 'وقت التحميل بيرجع لتاريخ بدء النقلة', b4.time_sources);
const rep4 = POD.issue(OPS, 'OP-224-4');
ok(rep4.code && rep4.data.time_sources.unload_end_at === 'date', 'التقرير القديم اتصدر بالاحتياطي', rep4.code);
const html4 = POD.html(POD.byCode(rep4.code));
ok(html4.includes('تاريخ النقلة'), 'الصفحة بتقول إن الوقت مصدره تاريخ النقلة');

// ===== ٢ج) استثناء مكتوب: التقرير يتصدر ويعلّم عليه =====
const repExc = POD.issue(ACC, 'OP-224-2', { exception_reason: 'النقلة خلصت قبل تفعيل توقيع العميل — المحضر الورقي عند التشغيل' });
ok(repExc.code && repExc.data.exception && repExc.data.exception.reason.length > 10, 'الاستثناء بيتسجل في التقرير بسببه', repExc.data.exception);
ok(repExc.data.exception.by === 'acc1' && !!repExc.data.exception.at, 'الاستثناء مسجّل مين اعتمده وامتى');
const htmlExc = POD.html(POD.byCode(repExc.code));
ok(/استثناء موثّق/.test(htmlExc) && htmlExc.includes('المحضر الورقي'), 'الصفحة المطبوعة بتعلّم على الاستثناء وسببه');

// ===== ٣) الإصدار وكود التحقق =====
const rep = POD.issue(OPS, 'OP-224-1');
ok(/^POD-\d{4}-\d{4}$/.test(rep.code), 'رقم التقرير بشكله الصحيح', rep.code);
ok(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(rep.verify_code), 'كود التحقق زي البوليصة (٨ خانات بشرطة)', rep.verify_code);
ok(rep.operation === 'OP-224-1' && rep.version === 1 && rep.status === 'صادر', 'التقرير مربوط بالنقلة ونسخته ١');
const again = POD.issue(ACC, 'OP-224-1');
ok(again.existing === true && again.code === rep.code, 'إعادة الإصدار بترجّع نفس التقرير (مفيش تكرار)', again.code);
const dup = D.db.prepare("SELECT COUNT(*) AS n FROM pod_reports WHERE operation='OP-224-1'").get().n;
ok(dup === 1, 'تقرير واحد لكل نقلة', dup);

// ===== ٤) التحقق العام: أقل بيانات ممكنة =====
const v = POD.verifyPublic(rep.verify_code);
ok(v && v.verify_code === rep.verify_code && v.operation === 'OP-224-1' && v.issued === true, 'التحقق العام بيرجّع الكود والنقلة', v);
ok(Object.keys(v).sort().join(',') === 'issued,issued_at,operation,report,verify_code', 'التحقق العام ما بيرجّعش مبالغ ولا بيانات شخصية', Object.keys(v));
ok(POD.verifyPublic('ZZZZ-ZZZZ') === null, 'كود مش موجود → null');
ok(POD.verifyPublic('!!') === null, 'كود مش بصيغة صحيحة → null');

// ===== ٥) صفحة الطباعة =====
const html = POD.html(POD.byCode(rep.code));
ok(/<html lang="ar" dir="rtl">/.test(html) && /@page\{size:A4/.test(html), 'صفحة A4 عربية قابلة للطباعة');
ok(html.includes('OP-224-1') && html.includes('شركة النور') && html.includes('سيد علي') && html.includes('ط ب س 1234'), 'الصفحة فيها النقلة والعميل والسواق والعربية');
ok(html.includes('2026-12-19 07:10') && html.includes('2026-12-19 18:20'), 'الصفحة فيها وقت التحميل ووقت التفريغ');
ok(html.includes(rep.verify_code) && html.includes('pod-verify.html'), 'الصفحة فيها كود التحقق ورابط التحقق');
ok(html.includes('/api/attachments/') && /توقيع العميل|توقيع عميل/.test(html), 'الصفحة بتعرض توقيع العميل');
ok(/صور التسليم/.test(html) && /تفريغ-1\.jpg/.test(html), 'الصفحة فيها صور التسليم');
ok(!/ج\.م|\bجنيه\b|amount/.test(html), 'الصفحة مفيش فيها مبالغ');

// ===== ٦) المسارات =====
const mk = (p, method, u) => { let out = null, html2 = null; const ctx = { p, method, u, url: new URL('http://x/'), req: {}, res: { writeHead: () => { }, end: (s) => { html2 = s; } }, send: (r, s, o) => { out = { status: s, body: o }; }, readBody: async () => ({}) }; return { ctx, got: () => out, html: () => html2 }; };
(async () => {
  let t = mk(['operations', 'OP-224-1', 'pod'], 'GET', OPS); await POD.route(t.ctx);
  ok(t.got().body.ready.ready === true && t.got().body.report.code === rep.code, 'GET /api/operations/:code/pod بيرجّع الجاهزية والتقرير');
  t = mk(['operations', 'OP-224-2', 'pod'], 'POST', SALES);
  let denied = false; try { await POD.route(t.ctx); } catch (e) { denied = /للتشغيل والحسابات/.test(e.message); }
  ok(denied, 'دور المبيعات مايصدرش تقرير');
  t = mk(['pod-reports', rep.code, 'print'], 'GET', OPS); await POD.route(t.ctx);
  ok(t.html() && t.html().includes('إثبات تسليم'), 'GET /api/pod-reports/:code/print بيرجّع صفحة الطباعة');

  // ===== ٧) الوصل: مسار تحقق عام + صفحة تحقق عامة =====
  ok(/p\[0\] === 'pod-verify'/.test(SERVER) && /podreport'\)\.verifyPublic/.test(SERVER), 'server.js فيه /api/pod-verify العام');
  ok(/require\('\.\/podreport'\)\.route\(/.test(SERVER), 'server.js بيوصل مسارات podreport');
  ok(/pod-verify/.test(PUBLIC) && /api\/pod-verify\//.test(PUBLIC), 'صفحة التحقق العامة public/pod-verify.html بتستهلك المسار');

  console.log('\n224: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
