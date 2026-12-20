'use strict';
// test/ujmisc-soc-vid.test.js — UJ-SOC-3 (النشر التلقائي) + UJ-VID-4 (ربط المحتوى بحملة) + UJ-DISP-07-1 (تأمين تلف البضاعة).
//   node test/ujmisc-soc-vid.test.js
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };
const throws = (fn, re, l) => { try { fn(); ok(false, l, 'مافشلش'); } catch (e) { ok(re.test(String(e.message)), l, e.message); } };

const DIR = path.join(os.homedir(), '.dz-test-socvid');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
try { require('../schemafix').ensure(D.db); } catch (e) { console.log('schemafix: ' + e.message); }
const SA = require('../socialauto');
const CL = require('../campaignlink');
const DI = require('../disputeins');

const mk = { username: 'mk1', name: 'مسوق', role: 'marketing' };
const boss = { username: 'ex1', name: 'مدير تنفيذي', role: 'executive' };

// ================= UJ-SOC-3 =================
throws(() => SA.create({ platform: 'سناب', body: 'x', scheduled_at: '2026-12-21T10:00' }, mk), /منصة غير معروفة/, 'منصة غير معروفة → مرفوض');
throws(() => SA.create({ platform: 'فيسبوك', body: '', scheduled_at: '2026-12-21T10:00' }, mk), /نص البوست/, 'من غير نص → مرفوض');
throws(() => SA.create({ platform: 'فيسبوك', body: 'عرض الشتاء', scheduled_at: 'بكرة' }, mk), /موعد النشر/, 'موعد غير صالح → مرفوض');

const p1 = SA.create({ platform: 'فيسبوك', body: 'عرض الشتاء على نقل الحاويات', scheduled_at: '2026-12-21T10:00', link: 'https://diziel.app' }, mk);
ok(p1.status === 'مسودة' && p1.id > 0, 'البوست اتسجل كمسودة');
throws(() => SA.publishOne(p1.id), /قبل موافقة بشرية/, 'مفيش نشر من غير موافقة → مرفوض');
SA.act(p1.id, 'submit', {}, mk);
ok(SA.get(p1.id).status === 'بانتظار الموافقة', 'submit → بانتظار الموافقة');
throws(() => SA.act(p1.id, 'approve', {}, mk), /مايوافقش/, 'اللي كتب البوست مايوافقش بنفسه');
throws(() => SA.act(p1.id, 'approve', {}, { username: 'sl1', role: 'sales' }), /للتسويق والإدارة/, 'دور مش مسؤول تسويق مايوافقش');
const ap = SA.act(p1.id, 'approve', {}, boss);
ok(ap.status === 'معتمد' && ap.approved_by === 'ex1', 'موافقة من الإدارة → معتمد');

// من غير مفاتيح المنصة = تجربة جافة مسجلة، مفيش نشر
const dry = SA.publishOne(p1.id);
ok(dry.ok === false && dry.dry_run === true && SA.get(p1.id).published_at === null, 'من غير مفاتيح المنصة → تجربة جافة ومسجلة (مش نشر وهمي)');
ok(/مفاتيح/.test(String(SA.get(p1.id).last_error || '')), 'سبب التجربة الجافة متسجل');
D.setSetting('social_max_attempts', 2);
SA.publishOne(p1.id);
ok(SA.get(p1.id).status === 'فشل', 'بعد وصول أقصى المحاولات (من الإعدادات) → فشل');

// بمفاتيح + تشغيل صريح = نشر، ومرة واحدة بس
D.setSetting('social_live', true);
D.setSetting('social_api', { 'فيسبوك': { token: 'tok-test' } });
const p2 = SA.create({ platform: 'فيسبوك', body: 'بوست تاني', scheduled_at: '2026-12-20T09:00' }, mk);
SA.act(p2.id, 'submit', {}, mk); SA.act(p2.id, 'approve', {}, boss);
const pub = SA.publishOne(p2.id);
ok(pub.ok === true && SA.get(p2.id).status === 'منشور' && SA.get(p2.id).published_at, 'بمفاتيح المنصة → نشر فعلي');
const again = SA.publishOne(p2.id);
ok(again.already === true && D.db.prepare("SELECT COUNT(*) n FROM social_posts WHERE published_at IS NOT NULL AND id=?").get(p2.id).n === 1, 'مايتنشرش مرتين (published_at قفل)');

// الجوب بينشر المستحق المعتمد بس
const p3 = SA.create({ platform: 'فيسبوك', body: 'مستحق', scheduled_at: '2026-12-19T09:00' }, mk);
SA.act(p3.id, 'submit', {}, mk); SA.act(p3.id, 'approve', {}, boss);
const due = SA.dueNow('2026-12-20T12:00:00Z');
ok(due.some((x) => x.ok === true), 'الجوب نشر المستحق المعتمد');
ok(SA.get(p1.id).status === 'فشل', 'غير المعتمد/الفاشل مش بينشر بالجوب');
throws(() => SA.act(p3.id, 'cancel', {}, boss), /بعد النشر/, 'إلغاء بعد النشر ممنوع');
const p4 = SA.create({ platform: 'لينكدإن', body: 'يلغي', scheduled_at: '2026-12-22T09:00' }, mk);
throws(() => SA.act(p4.id, 'cancel', {}, boss), /سبب الإلغاء/, 'إلغاء من غير سبب → مرفوض');
ok(SA.act(p4.id, 'cancel', { reason: 'اتأجل' }, boss).status === 'ملغي', 'الإلغاء بسبب');

// ================= UJ-VID-4 =================
D.db.prepare("INSERT INTO campaigns(code,name,audience,channel,active) VALUES(?,?,?,?,?)").run('CMP-001', 'حملة الشتاء', 'عميل', 'فيسبوك', 1);
D.db.prepare("INSERT INTO campaigns(code,name,audience,channel,active) VALUES(?,?,?,?,?)").run('CMP-002', 'حملة السواقين', 'سائق', 'تيك توك', 1);
const insC = D.db.prepare("INSERT INTO content_items(title,channel,audience,kind,status,campaign,views,clicks,leads,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)");
insC.run('فيديو الشتاء', 'فيسبوك', 'عميل', 'فيديو', 'published', 'CMP-001', 1000, 50, 5, '2026-12-10');
insC.run('بوست الشتاء', 'إنستجرام', 'عميل', 'منشور', 'published', 'CMP-001', 500, 20, 2, '2026-12-11');
insC.run('بوست السواقين', 'تيك توك', 'سائق', 'فيديو', 'scheduled', 'CMP-002', 0, 0, 0, '2026-12-12');
insC.run('بوست مش مربوط', 'فيسبوك', 'الكل', 'منشور', 'draft', null, 0, 0, 0, '2026-12-12');
const orphanId = D.db.prepare("SELECT id FROM content_items WHERE title='بوست مش مربوط'").get().id;

const rep = CL.report({});
const c1 = rep.campaigns.find((x) => x.campaign === 'CMP-001');
ok(c1.content === 2 && c1.published === 2 && c1.views === 1500 && c1.clicks === 70, 'حملة الشتاء: محتوى ٢ · منشور ٢ · مشاهدات ١٥٠٠ · كليكات ٧٠', c1);
ok(c1.ctr_pct === 4.7 && c1.lead_pct === 10, 'نسب الحملة (CTR ٤.٧٪ · ليدز ١٠٪)', { ctr: c1.ctr_pct, lead: c1.lead_pct });
const c2 = rep.campaigns.find((x) => x.campaign === 'CMP-002');
ok(c2.content === 1 && c2.scheduled === 1 && c2.views === 0, 'أرقام الحملة التانية منفصلة (عزل)', c2);
ok(rep.unattributed_count === 1 && rep.unattributed[0].title === 'بوست مش مربوط', 'المحتوى غير المربوط ظاهر');

throws(() => CL.link(orphanId, 'CMP-999', mk), /غير موجود/, 'ربط بكود حملة مش موجود → مرفوض');
const lk = CL.link(orphanId, 'cmp-001', mk);
ok(lk.campaign === 'CMP-001', 'الربط بيحوّل الكود لحروف كبيرة ويتسجل');
ok(CL.report({}).campaigns.find((x) => x.campaign === 'CMP-001').content === 3, 'بعد الربط الحملة بقت ٣ محتوى');
ok(CL.link(orphanId, '', mk).campaign === null, 'فك الربط بكود فاضي');
const pubId = D.db.prepare("SELECT id FROM content_items WHERE title='فيديو الشتاء'").get().id;
throws(() => CL.link(pubId, 'CMP-002', mk), /بعد النشر/, 'محتوى منشور مايتنقلش لحملة تانية');
ok(CL.report({ campaign: 'cmp-002' }).campaigns.length === 1, 'فلتر حملة واحدة');

// ================= UJ-DISP-07-1 =================
D.db.prepare("INSERT INTO operations(code,status,declared_value) VALUES(?,?,?)").run('OP-D1', 'تم التسليم', 250000);
D.db.prepare("INSERT INTO incidents(code,date,type,status,title,operation,claim) VALUES(?,?,?,?,?,?,?)").run('IC-1', '2026-12-15', 'تلف بضاعة', 'تحت المعالجة', 'تلف شحنة', 'OP-D1', 180000);
D.db.prepare("INSERT INTO incidents(code,date,type,status,title) VALUES(?,?,?,?,?)").run('IC-2', '2026-12-16', 'تأخير', 'مفتوح', 'تأخير');

const v0 = DI.view('IC-1');
ok(v0.declared_value === 250000 && v0.declared_from === 'النقلة', 'القيمة المعلنة بتتقرا من النقلة لو مش متسجلة على النزاع', { d: v0.declared_value, f: v0.declared_from });
throws(() => DI.save('IC-9', { ins_company: 'x' }, mk), /غير موجود/, 'نزاع مش موجود → مرفوض');
throws(() => DI.save('IC-1', {}, mk), /شركة التأمين/, 'من غير شركة تأمين → مرفوض');
throws(() => DI.save('IC-1', { ins_company: 'مصر للتأمين', claim_status: 'تحت الدراسة' }, mk), /حالة مطالبة/, 'حالة غير معروفة → مرفوض');
throws(() => DI.save('IC-1', { ins_company: 'مصر للتأمين', claim_amount: 300000 }, mk), /أكبر من القيمة المعلنة/, 'مطالبة أكبر من القيمة المعلنة → مرفوض');
const sv = DI.save('IC-1', { ins_company: 'مصر للتأمين', ins_policy_no: 'POL-77', claim_no: 'CLM-9', claim_status: 'مطالبة مقدمة', claim_amount: 180000 }, mk);
ok(sv.insurance.company === 'مصر للتأمين' && sv.insurance.claim_amount === 180000 && sv.insurance.filed_at, 'المطالبة اتسجلت بتاريخ تقديم', sv.insurance);
throws(() => DI.save('IC-1', { ins_company: 'مصر للتأمين', claim_status: 'مطالبة مقدمة', claim_amount: 180000, recovered_amount: 200000 }, mk), /المسترد أكبر/, 'مسترد أكبر من المطالبة → مرفوض');
const st = DI.save('IC-1', { ins_company: 'مصر للتأمين', claim_status: 'مسددة', claim_amount: 180000, recovered_amount: 150000 }, mk);
ok(st.insurance.settled_at && st.insurance.recovered === 150000, 'التسوية بتسجل تاريخ الإقفال والمسترد');
ok(D.db.prepare('SELECT COUNT(*) n FROM expenses').get().n === 0, 'مفيش حركة مالية تلقائية من المطالبة');
const ir = DI.report({});
ok(ir.with_insurance === 1 && ir.claimed_total === 180000 && ir.recovered_total === 150000, 'تقرير التأمين: مطالبة ١٨٠ ألف ومسترد ١٥٠ ألف', { w: ir.with_insurance, c: ir.claimed_total, r: ir.recovered_total });
ok(ir.recovery_pct === 83.3, 'نسبة الاسترداد ٨٣.٣٪', ir.recovery_pct);
ok(ir.by_company[0].company === 'مصر للتأمين' && ir.by_company[0].claims === 1, 'التجميع لكل شركة تأمين');

// ================= المسارات =================
(async () => {
  let sent = null;
  const mkctx = (u, p, method, url, body) => ({ p, method: method || 'GET', u, url: { searchParams: new URLSearchParams(url || '') }, res: {}, send: (r, c, b) => { sent = { c, b }; }, readBody: async () => body || {} });
  await SA.route(mkctx(mk, ['social-posts']));
  ok(sent && sent.c === 200 && Array.isArray(sent.b.rows) && sent.b.statuses, 'GET /api/social-posts');
  sent = null;
  await SA.route(mkctx(mk, ['social-posts'], 'POST', '', { platform: 'يوتيوب', body: 'فيديو', scheduled_at: '2026-12-25T10:00' }));
  ok(sent && sent.b.id > 0 && sent.b.status === 'مسودة', 'POST بوست جديد');
  sent = null;
  await CL.route(mkctx(mk, ['growth', 'campaign-links']));
  ok(sent && sent.c === 200 && Array.isArray(sent.b.campaigns), 'GET /api/growth/campaign-links');
  sent = null;
  await DI.route(mkctx({ username: 'acc1', role: 'accountant' }, ['disputes', 'IC-1', 'insurance']));
  ok(sent && sent.c === 200 && sent.b.insurance.company, 'GET /api/disputes/IC-1/insurance');
  let blocked = false;
  try { await DI.route(mkctx({ username: 'p', role: 'portal' }, ['disputes', 'IC-1', 'insurance'])); } catch (e) { blocked = e.status === 403; }
  ok(blocked, 'البوابة ما تشوفش مطالبات التأمين → 403');
  ok(await SA.route({ p: ['x'], method: 'GET' }) === false && await CL.route({ p: ['x'], method: 'GET' }) === false && await DI.route({ p: ['x'], method: 'GET' }) === false, 'المسارات التانية بترجّع false');

  console.log('\n' + (fail ? '✗' : '✓') + ' soc+vid+disp: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
