'use strict';
// ============================================================================
// UJ-ADS-4 · UJ-MK-05 — كود الحملة وتحويله لتسجيل · والرابط المُتتبَّع للحملة
//   node test/uj-ads4-mk05-campaign.test.js
//
// اللي بيثبته:
//   UJ-ADS-4: كود الحملة (utm_campaign) بيتكتب على التسجيل نفسه، وأرقام الحملة
//             (تسجيلات · معتمد · مشاهدة صفحة الهبوط) بتتحسب من مكان واحد (campaignattr.stats).
//   UJ-MK-05: كل حملة ليها رابط مُتتبَّع /c/CODE، الصفحة بتفتح وبتعدّ المشاهدة،
//             والـCTA فيها شايل utm_campaign — وحملة موقوفة/منتهية مش بتفتح.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujads4');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
// قرار محمد ٣١ ديسمبر ٢٠٢٦: الإيميل إجباري — كود التحقق بيتكتب في ملف السجل على التيست
process.env.DIZIEL_OTP_ECHO_FILE = path.join(DIR, 'otp.txt');

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const SF = require('../schemafix');
const CA = require('../campaignattr');
const CP = require('../campaignpage');
const G = require('../growth');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => ok(String(a) === String(b), (m || '') + ' — متوقع ' + b + ' · طلع ' + a);

const now = () => new Date().toISOString();

function mkUser(kind) {
  const phone = '0100000' + String(Math.floor(Math.random() * 9000) + 1000);
  return Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,perms,phone,active,must_change,created_at) VALUES(?,?,?,?,?,?,?,1,0,?)")
    .run(phone, 'حساب ' + phone, 'portal', null, null, JSON.stringify({ kind: kind || 'client' }), phone, now()).lastInsertRowid);
}
function mkSignup(uid, extra) {
  return Number(D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,status,created_at) VALUES(?,?,?,?,?,?)")
    .run(uid, 'client', 'عميل ' + uid, '01000000000', 'بانتظار المراجعة', now()).lastInsertRowid);
}
function mkCampaign(code, extra) {
  const o = Object.assign({ code, name: 'حملة ' + code, audience: 'عميل', channel: 'فيسبوك', active: 1, created_at: now() }, extra || {});
  D.db.prepare('INSERT INTO campaigns(code,name,audience,channel,start_date,end_date,notes,active,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(o.code, o.name, o.audience, o.channel, o.start_date || null, o.end_date || null, o.notes || null, o.active, o.created_at);
}
async function callGrowth(p, qs, role) {
  let out = null, code = 200;
  const u = new URL('http://x/api/' + p.join('/') + (qs || ''));
  const ctx = {
    req: { url: u.pathname + u.search, headers: {} }, res: {}, url: u, p, method: 'GET', u: { id: 1, username: 'qa', role: role || 'admin' },
    send: (r, c, b) => { out = b; code = c; }, readBody: async () => ({}),
    bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m || 'ممنوع'), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'مش موجود'), { status: 404 }),
  };
  try { const handled = await G.route(ctx); if (handled === false) { code = 404; out = { error: 'not handled' }; } } catch (e) { code = e.status || 500; out = { error: e.message }; }
  return { code, out };
}

(async () => {
  SF.ensure(D.db);

  await t('UJ-ADS-4 عمود campaign موجود على signups (والتسجيل القديم اللي في utm بيتعبّى منه)', () => {
    const cols = D.db.prepare('PRAGMA table_info(signups)').all().map((r) => r.name);
    ok(cols.includes('campaign'), 'عمود signups.campaign ناقص');
  });

  mkCampaign('CMP-001');
  mkCampaign('CMP-002', { active: 0 });
  mkCampaign('CMP-003', { end_date: '2020-01-01' });

  await t('UJ-ADS-4 كود الحملة بيتكتب على التسجيل بعد التحقق إن الحملة موجودة', () => {
    const uid = mkUser(); mkSignup(uid);
    eq(CA.set(uid, 'cmp-001'), 'CMP-001', 'الكود الصغير بيتحوّل كابيتال');
    eq(D.db.prepare('SELECT campaign FROM signups WHERE user_id=?').get(uid).campaign, 'CMP-001');
  });

  await t('UJ-ADS-4 كود مش موجود أو شكل غلط ما بيتكتبش (مفيش بيانات وهمية)', () => {
    const uid = mkUser(); mkSignup(uid);
    ok(CA.set(uid, 'CMP-999') == null, 'حملة مش موجودة لازم ترجع فاضي');
    ok(CA.set(uid, 'hello') == null, 'شكل مش كود حملة لازم يرجع فاضي');
    ok(D.db.prepare('SELECT campaign FROM signups WHERE user_id=?').get(uid).campaign == null, 'العمود لازم يفضل فاضي');
  });

  await t('UJ-ADS-4 التسجيل القديم: كود الحملة اللي في utm JSON بيتعبّى في العمود', () => {
    const uid = mkUser(); const sid = mkSignup(uid);
    D.db.prepare('UPDATE signups SET utm=? WHERE id=?').run(JSON.stringify({ source: 'facebook', campaign: 'CMP-001' }), sid);
    // نداء ensure مرة تانية بيشتغل على نفس العملية — فبنعيد التعبئة يدويًا بنفس الجملة اللي في الموديول
    D.db.exec("UPDATE signups SET campaign=UPPER(TRIM(json_extract(utm,'$.campaign'))) WHERE (campaign IS NULL OR campaign='') AND utm IS NOT NULL AND json_valid(utm) AND TRIM(COALESCE(json_extract(utm,'$.campaign'),''))<>''");
    eq(D.db.prepare('SELECT campaign FROM signups WHERE id=?').get(sid).campaign, 'CMP-001');
  });

  await t('UJ-ADS-4 أرقام الحملة: تسجيلات + معتمد (بالحالة العربي المخزّنة)', () => {
    const s0 = CA.stats('CMP-001');
    ok(s0.signups >= 2, 'التسجيلات المفروض اتنين على الأقل — طلع ' + s0.signups);
    eq(s0.approved, 0, 'مفيش معتمد لسه');
    const sid = D.db.prepare('SELECT id FROM signups WHERE campaign=? LIMIT 1').get('CMP-001').id;
    D.db.prepare('UPDATE signups SET status=? WHERE id=?').run('معتمد', sid);
    eq(CA.stats('CMP-001').approved, 1, 'المعتمد بيتعدّ بالحالة «معتمد»');
  });

  await t('UJ-MK-05 الرابط المُتتبَّع: /c/CODE بيفتح وبيعدّ المشاهدة والـCTA شايل utm_campaign', () => {
    const html = CP.handle('https://diziel.app', 'CMP-001', { headers: { 'user-agent': 'qa', referer: '' } }, { name: 'ديزل' });
    ok(html && html.indexOf('utm_campaign=CMP-001') > 0, 'الـCTA لازم يشيل utm_campaign=CMP-001');
    ok(html.indexOf('utm_medium=landing') > 0, 'الـCTA لازم يشيل utm_medium=landing');
    ok(html.indexOf('/quote?') > 0, 'الـCTA بيروح لصفحة عرض السعر');
    ok(CP.views('CMP-001') >= 1, 'المشاهدة ما اتسجلتش');
  });

  await t('UJ-MK-05 حملة موقوفة أو منتهية: الصفحة مش بتفتح (404)', () => {
    ok(CP.handle('https://diziel.app', 'CMP-002', { headers: {} }, null) === null, 'الموقوفة فتحت');
    ok(CP.handle('https://diziel.app', 'CMP-003', { headers: {} }, null) === null, 'المنتهية فتحت');
    ok(CP.handle('https://diziel.app', 'CMP-777', { headers: {} }, null) === null, 'المش موجودة فتحت');
  });

  await t('UJ-MK-05 قايمة الحملات بترجع الرابط المُتتبَّع + مشاهدة الصفحة + التسجيلات', async () => {
    const r = await callGrowth(['growth', 'campaigns']);
    eq(r.code, 200, 'كود الرد');
    const c = (r.out.campaigns || []).find((x) => x.code === 'CMP-001');
    ok(c, 'الحملة مش في الرد');
    eq(c.link, '/c/CMP-001', 'الرابط');
    ok(c.stats.landing >= 1, 'مشاهدة صفحة الهبوط لازم تكون محسوبة');
    ok(c.stats.signups >= 2, 'التسجيلات لازم تكون محسوبة');
    ok(c.stats.approved >= 1, 'المعتمد لازم يكون محسوب');
  });

  await t('UJ-ADS-4 growth.campaignStats مبقاش بيقرا عمود مش موجود ولا حالة إنجليزي', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'growth.js'), 'utf8');
    ok(src.indexOf("status='approved'") < 0, 'لسه بيعدّ المعتمد بـapproved');
    ok(/campaignattr'\)\.stats/.test(src), 'لازم ياخد الأرقام من campaignattr.stats (مكان واحد)');
  });

  await t('UJ-ADS-4 التقرير الأسبوعي بيعدّ المعتمد بالحالة الصحيحة (مش approved الإنجليزي)', async () => {
    const r = await callGrowth(['growth', 'report'], '?from=2000-01-01&to=2100-01-01');
    eq(r.code, 200, 'كود الرد: ' + JSON.stringify(r.out && r.out.error || ''));
    ok(r.out.signups && r.out.signups.new >= 3, 'التسجيلات الجديدة: ' + JSON.stringify(r.out.signups));
    ok(r.out.signups.approved >= 1, 'المعتمد لازم يكون محسوب: ' + JSON.stringify(r.out.signups));
  });

  await t('UJ-ADS-4 تسجيل حقيقي من المسار: utm_campaign في الطلب بيوصل لعمود الحملة', async () => {
    const OB = require('../onboard');
    let out = null, code = 200;
    const body = { kind: 'client', name: 'شركة اختبار', phone: '01012345678', password: 'a'.repeat(20), email: 'qa' + Date.now() + '@example.com', utm: { campaign: 'CMP-001' }, accept_terms: true, marketing: false, client_class: 'شركة', national_id: '29812310101234' };   // PARTY-CLIENT-CLASS (٢٥ ديسمبر): نوع العميل إجباري على التسجيل · national_id: بطاقة المسؤول (بدونها onboard بيموت — عيب مسجل عند وكيل الإصلاح)
    const ctx = {
      req: { url: '/api/signup', headers: { 'x-requested-with': 'app' }, socket: {} }, res: {}, url: new URL('http://x/api/signup'), p: ['signup'], method: 'POST',
      send: (r, c, b) => { out = b; code = c; }, readBody: async () => body,
      bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m || 'ممنوع'), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'مش موجود'), { status: 404 }),
      HttpErr: class extends Error { constructor(s, m) { super(m); this.status = s; } },
    };
    try { await OB.publicRoute(ctx); } catch (e) { /* إرسال كود الإيميل ممكن يفشل في التيست — التسجيل نفسه بيتم قبله */ }
    const row = D.db.prepare("SELECT s.campaign FROM signups s JOIN users u ON u.id=s.user_id WHERE u.username=?").get('01012345678');
    ok(row, 'التسجيل ما اتعملش');
    eq(row.campaign, 'CMP-001', 'كود الحملة على التسجيل');
  });

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-ADS-4 · UJ-MK-05: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
