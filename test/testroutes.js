'use strict';
// ============================================================================
// TEST-ROUTES — كل مسار في بوابة العميل وتطبيق السواق والبوالص والليدجر والأطراف
//   تشغيل: node test/testroutes.js   (قاعدة مؤقتة من الصفر، مفيش لمس لبرود)
//   لكل مسار: صاحب الدور يوصل · غيره 401/403/404 · مفيش بيانات تيست · مفيش 5xx
// ============================================================================
const path = require('path'), fs = require('fs'), os = require('os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-'));
process.env.DATA_DIR = DIR;
process.env.PORT = String(3960 + (process.pid % 30));
process.env.ADMIN_PASSWORD = 'Tv!pass1234';
process.env.FEATURE_2FA = '0';        // اختبار محلي: من غير تحقق بخطوتين
process.env.DIZIEL_BREAKGLASS = '1';   // اختبار محلي: الدخول من غير كود إيميل (مفيش بريد في البيئة دي)
const BASE = 'http://127.0.0.1:' + process.env.PORT;

const D = require('../db');
const T = { pass: 0, fail: [], notes: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; } else { T.fail.push(name + (extra ? ' :: ' + extra : '')); } };
const codes = { test: [], real: [] };
const addCode = (kind, c) => { codes[kind].push(c); return c; };

// ---------- بيانات الاختبار ----------
function cols(t) { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } }
// أعمدة برود الإجبارية من غير قيمة افتراضية (زي bols.seal_no) بتتملي بقيمة فريدة، عشان البيانات تدخل على شكل الجدول الحقيقي
let _fill = 0;
function ins(t, o) {
  const info = D.db.prepare(`PRAGMA table_info("${t}")`).all(); if (!info.length) return;
  const have = new Set(info.map(c => c.name)); const row = {};
  for (const k of Object.keys(o)) if (have.has(k)) row[k] = o[k];
  if (!Object.keys(row).length) return;
  for (const c of info) if (c.notnull && c.dflt_value === null && !c.pk && !(c.name in row)) row[c.name] = /INT|REAL|NUM/i.test(c.type) ? ++_fill : 'fill-' + (++_fill);
  const k = Object.keys(row);
  D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => row[x]));
}
function user(name, role, party) { const h = D.hashPw('pw-' + name); ins('users', { username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@gmail.com', party: party || null }); return name; }

function fixture() {
  // قرار محمد ١١ ديسمبر: حسابا admin و elhadidi بيشوفوا التيست افتراضيًا. الاختبار بيقفل العرض لـadmin عشان يفحص الإخفاء.
  D.db.exec('CREATE TABLE IF NOT EXISTS demo_pref (username TEXT PRIMARY KEY, on_ INTEGER NOT NULL DEFAULT 0, at TEXT)');
  D.db.prepare("INSERT OR REPLACE INTO demo_pref (username, on_) VALUES ('admin', 0)").run();
  try { require('../stages'); } catch (e) { console.error('stages load', e.message); }   // بيعمل جدول op_stage_events اللي computeAll بيقرا منه
  // جداول مش موجودة في سكيما الكود لكن موجودة على برود (مقاسة ١١ ديسمبر): places.is_test و fx_rates
  try { D.db.exec('ALTER TABLE places ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
  D.db.exec('CREATE TABLE IF NOT EXISTS fx_rates (id INTEGER PRIMARY KEY AUTOINCREMENT, currency TEXT, rate_date TEXT, rate_to_egp REAL, set_by TEXT, note TEXT, is_test INTEGER NOT NULL DEFAULT 0)');
  const today = new Date().toISOString().slice(0, 10);

  // أطراف: عميل حقيقي (للاختبار) وعميل تيست
  ins('parties', { code: addCode('real', 'RPT-01'), name: 'عميل حقيقي', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('parties', { code: addCode('test', 'TST-PT-01'), name: 'عميل تيست', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 1 });
  ins('trucks', { code: addCode('real', 'RTRK-01'), type: 'تريلا', supplier: 'RPT-01', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: addCode('test', 'TST-TRK-01'), type: 'تريلا', supplier: 'TST-PT-01', status: 'نشط', approval: 'معتمد', is_test: 1 });
  ins('drivers', { code: addCode('real', 'RDRV-01'), name: 'سواق حقيقي', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: addCode('test', 'TST-DRV-01'), name: 'سواق تيست', status: 'نشط', approval: 'معتمد', is_test: 1 });
  ins('offers', { code: addCode('real', 'ROF-01'), client: 'RPT-01', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضاعة', tons: 10, date: today, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
  ins('offers', { code: addCode('test', 'TST-OF-01'), client: 'TST-PT-01', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'بضاعة', tons: 10, date: today, status: 'تم الاتفاق', approval: 'معتمد', is_test: 1 });
  // عرض تيست لعميل حقيقي: ده اللي بيختبر استثناء البوابة (الطرف الحقيقي مايشوفش رحلة/عرض تيست)
  ins('offers', { code: addCode('test', 'TST-OF-02'), client: 'RPT-01', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'بضاعة', tons: 10, date: today, status: 'تم الاتفاق', approval: 'معتمد', is_test: 1 });

  const op = (code, offer, truck, driver, is_test) => ins('operations', { code: addCode(is_test ? 'test' : 'real', code), offer, truck, driver, status: 'جاري التنفيذ', start_date: today, tons: 10, c_rate: 100, s_rate: 90, approval: 'معتمد', is_test });
  op('ROP-01', 'ROF-01', 'RTRK-01', 'RDRV-01', 0);
  op('ROP-02', 'ROF-01', 'RTRK-01', 'RDRV-01', 0);
  op('TST-OP-01', 'TST-OF-01', 'TST-TRK-01', 'TST-DRV-01', 1);
  op('TST-OP-02', 'TST-OF-01', 'TST-TRK-01', 'TST-DRV-01', 1);
  op('TST-OP-03', 'TST-OF-01', 'TST-TRK-01', 'TST-DRV-01', 1);
  op('TST-OP-04', 'TST-OF-02', 'RTRK-01', 'RDRV-01', 1);   // تيست على عميل وسواق حقيقيين
  ins('ledger', { code: addCode('real', 'RTX-01'), date: today, type: 'تحصيل من عميل', party: 'RPT-01', operation: 'ROP-01', amount: 100, payment: 100, currency: 'EGP', is_test: 0 });
  ins('ledger', { code: addCode('test', 'TST-TX-01'), date: today, type: 'تحصيل من عميل', party: 'TST-PT-01', operation: 'TST-OP-01', amount: 100, payment: 100, currency: 'EGP', is_test: 1 });
  ins('custody', { code: addCode('real', 'RCU-01'), party: 'RPT-01', operation: 'ROP-01', amount: 50, review: 'معتمدة', is_test: 0 });
  ins('custody', { code: addCode('test', 'TST-CU-01'), party: 'TST-PT-01', operation: 'TST-OP-01', amount: 50, review: 'معتمدة', is_test: 1 });
  ins('bols', { bol_no: addCode('real', 'RBOL-01'), op_code: 'ROP-01', version: 1, status: 'valid', snapshot: '{}', is_test: 0 });
  ins('bols', { bol_no: addCode('test', 'TST-BOL-01'), op_code: 'TST-OP-01', version: 1, status: 'valid', snapshot: '{}', is_test: 1 });
  ins('places', { code: addCode('real', 'RPLC-01'), name: 'مكان حقيقي', kind: 'تحميل', active: 1, is_test: 0 });
  ins('places', { code: addCode('test', 'TST-PLC-01'), name: 'مكان تيست', kind: 'تحميل', active: 1, is_test: 1 });
  ins('fx_rates', { currency: 'USD', rate_date: today, rate_to_egp: 50, set_by: 'admin', note: 'سعر حقيقي', is_test: 0 });
  ins('signups', { user_id: 1, kind: 'client', name: 'طلب حقيقي', status: 'جديد', is_test: 0 });

  // مستخدمين
  for (const [n, role, party] of [['admin','admin'],['exec','executive'],['sales1','sales'],['ops1','operations'],['acc1','accountant'],['data1','data'],['client1','portal','RPT-01'],['owner1','portal','RPT-02'],['sup1','portal','RPT-03'],['drv1','driver','RDRV-01']]) user(n, role, party);
  ins('parties', { code: 'RPT-02', name: 'مالك حقيقي', type: 'مالك فرد', status: 'نشط', is_test: 0 });
  ins('parties', { code: 'RPT-03', name: 'مورد حقيقي', type: 'مورد', status: 'نشط', is_test: 0 });
  ins('trucks', { code: 'RTRK-04', type: 'تريلا', supplier: 'RPT-02', owner1: 'RPT-02', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: 'RTRK-03', type: 'تريلا', supplier: 'RPT-03', head_plate: 'س ص ع 321', status: 'نشط', approval: 'معتمد', is_test: 0 });
  D.db.prepare("UPDATE users SET perms=? WHERE username='client1'").run(JSON.stringify({ accounts: true }));
  D.db.exec("UPDATE users SET phone='01000000001' WHERE role IN ('portal','driver')");
  if (cols('users').has('phone_verified')) D.db.exec("UPDATE users SET phone_verified=1");
}

// ---------- HTTP ----------
const jar = {};
async function login(who) {
  const r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify({ username: who, password: 'pw-' + who }) });
  jar[who] = (r.headers.getSetCookie() || []).map(c => c.split(';')[0]).join('; ');
  if (!r.ok) console.log('  ! دخول ' + who + ' فشل: ' + r.status + ' ' + (await r.text()).slice(0, 120));
}
async function call(method, p, who) {
  const h = { 'x-requested-with': 'app', 'content-type': 'application/json' }; if (who) h.cookie = jar[who];
  const r = await fetch(BASE + p, { method, headers: h, body: method === 'GET' ? undefined : '{}' });
  const body = await r.text(); return { status: r.status, body };
}
const get = (p, who) => call('GET', p, who);

// المسارات متطلعة من شروط p[0]/p[1] في portal.js و appapi.js و driver.js و bol.js و docs.js و server.js
const ROUTES = [
  ["GET", "/api/bol/:id1"],
  ["GET", "/api/bol/:id1/gate"],
  ["GET", "/api/bol/:id1/print"],
  ["GET", "/api/bol/gate-status"],
  ["POST", "/api/bol/issue"],
  ["GET", "/api/bol/list"],
  ["GET", "/api/bol/terms-review"],
  ["POST", "/api/bol/terms-review"],
  ["POST", "/api/driver/custody-confirm"],
  ["GET", "/api/driver/home"],
  ["GET", "/api/driver/invites"],
  ["POST", "/api/driver/invites/:id2/accept"],
  ["POST", "/api/driver/invites/:id2/reject"],
  ["GET", "/api/driver/link"],
  ["POST", "/api/driver/link"],
  ["DELETE", "/api/driver/link/:id2"],
  ["DELETE", "/api/driver/link/:id2/unlink"],
  ["POST", "/api/driver/link/:id2/unlink"],
  ["POST", "/api/driver/link/:id2/unlink-approve"],
  ["GET", "/api/driver/link/trucks"],
  ["GET", "/api/driver/money"],
  ["POST", "/api/driver/ops/:id2/accept"],
  ["POST", "/api/driver/pod"],
  ["POST", "/api/driver/points"],
  ["GET", "/api/driver/profile-docs"],
  ["POST", "/api/driver/profile-docs"],
  ["POST", "/api/driver/sos"],
  ["POST", "/api/driver/stage"],
  ["POST", "/api/driver/status"],
  ["POST", "/api/driver/waybill"],
  ["POST", "/api/driver/weights"],
  ["POST", "/api/ledger/:id1/approve"],
  ["POST", "/api/ledger/:id1/reject"],
  ["POST", "/api/ledger/:id1/void"],
  ["POST", "/api/parties/:id1/det-profile"],
  ["GET", "/api/parties/:id1/places"],
  ["POST", "/api/portal/account/delete"],
  ["POST", "/api/portal/addresses/:id2"],
  ["PUT", "/api/portal/addresses/:id2"],
  ["POST", "/api/portal/bols/:id2/decision"],
  ["PUT", "/api/portal/bols/:id2/decision"],
  ["POST", "/api/portal/book/:id2"],
  ["PUT", "/api/portal/book/:id2"],
  ["POST", "/api/portal/cargo-types/:id2"],
  ["PUT", "/api/portal/cargo-types/:id2"],
  ["GET", "/api/portal/collections"],
  ["POST", "/api/portal/contracts/:id2"],
  ["PUT", "/api/portal/contracts/:id2"],
  ["GET", "/api/portal/credit"],
  ["GET", "/api/portal/credit-limit"],
  ["POST", "/api/portal/driver/docs"],
  ["POST", "/api/portal/drivers/:id2"],
  ["PUT", "/api/portal/drivers/:id2"],
  ["POST", "/api/portal/drivers/invite"],
  ["PUT", "/api/portal/drivers/invite"],
  ["GET", "/api/portal/export"],
  ["POST", "/api/portal/fuel/:id2"],
  ["PUT", "/api/portal/fuel/:id2"],
  ["GET", "/api/portal/fuel/statement"],
  ["POST", "/api/portal/links/:id2/approve"],
  ["PUT", "/api/portal/links/:id2/approve"],
  ["POST", "/api/portal/links/:id2/reject"],
  ["PUT", "/api/portal/links/:id2/reject"],
  ["POST", "/api/portal/links/:id2/unlink"],
  ["PUT", "/api/portal/links/:id2/unlink"],
  ["POST", "/api/portal/links/:id2/unlink-approve"],
  ["PUT", "/api/portal/links/:id2/unlink-approve"],
  ["GET", "/api/portal/me"],
  ["PUT", "/api/portal/me"],
  ["POST", "/api/portal/me/logout-all"],
  ["GET", "/api/portal/notif-prefs"],
  ["POST", "/api/portal/notif-prefs"],
  ["POST", "/api/portal/pay-method/:id2"],
  ["PUT", "/api/portal/pay-method/:id2"],
  ["POST", "/api/portal/pay-methods/:id2"],
  ["PUT", "/api/portal/pay-methods/:id2"],
  ["POST", "/api/portal/pay/start"],
  ["PUT", "/api/portal/pay/start"],
  ["POST", "/api/portal/payments/:id2"],
  ["PUT", "/api/portal/payments/:id2"],
  ["POST", "/api/portal/places/:id2"],
  ["PUT", "/api/portal/places/:id2"],
  ["POST", "/api/portal/projects/:id2"],
  ["PUT", "/api/portal/projects/:id2"],
  ["POST", "/api/portal/quotes/:id2"],
  ["PUT", "/api/portal/quotes/:id2"],
  ["POST", "/api/portal/reports/:id2"],
  ["PUT", "/api/portal/reports/:id2"],
  ["GET", "/api/portal/reports/:id2/photo/:id4"],
  ["GET", "/api/portal/requests/:id2"],
  ["POST", "/api/portal/requests/:id2"],
  ["PUT", "/api/portal/requests/:id2"],
  ["POST", "/api/portal/requests/:id2/cancel"],
  ["PUT", "/api/portal/requests/:id2/cancel"],
  ["POST", "/api/portal/requests/:id2/delete"],
  ["PUT", "/api/portal/requests/:id2/delete"],
  ["POST", "/api/portal/requests/:id2/offers/:id4"],
  ["PUT", "/api/portal/requests/:id2/offers/:id4"],
  ["POST", "/api/portal/requests/:id2/order"],
  ["PUT", "/api/portal/requests/:id2/order"],
  ["POST", "/api/portal/requests/:id2/update"],
  ["PUT", "/api/portal/requests/:id2/update"],
  ["POST", "/api/portal/requests/alerts/:id3/seen"],
  ["PUT", "/api/portal/requests/alerts/:id3/seen"],
  ["POST", "/api/portal/requests/cards"],
  ["PUT", "/api/portal/requests/cards"],
  ["POST", "/api/portal/requests/delete"],
  ["PUT", "/api/portal/requests/delete"],
  ["POST", "/api/portal/requests/draft"],
  ["PUT", "/api/portal/requests/draft"],
  ["POST", "/api/portal/requests/fills"],
  ["PUT", "/api/portal/requests/fills"],
  ["POST", "/api/portal/requests/limits"],
  ["PUT", "/api/portal/requests/limits"],
  ["POST", "/api/portal/requests/rename"],
  ["PUT", "/api/portal/requests/rename"],
  ["POST", "/api/portal/requests/topups"],
  ["PUT", "/api/portal/requests/topups"],
  ["GET", "/api/portal/sessions"],
  ["POST", "/api/portal/sessions/:id2/revoke"],
  ["POST", "/api/portal/shipments/:id2/detention"],
  ["PUT", "/api/portal/shipments/:id2/detention"],
  ["POST", "/api/portal/shipments/:id2/settle-ok"],
  ["PUT", "/api/portal/shipments/:id2/settle-ok"],
  ["POST", "/api/portal/shipments/:id2/truck"],
  ["PUT", "/api/portal/shipments/:id2/truck"],
  ["POST", "/api/portal/social-check/:id2"],
  ["PUT", "/api/portal/social-check/:id2"],
  ["POST", "/api/portal/social/:id2"],
  ["PUT", "/api/portal/social/:id2"],
  ["POST", "/api/portal/team/:id2"],
  ["PUT", "/api/portal/team/:id2"],
  ["POST", "/api/portal/team/:id2/delete"],
  ["PUT", "/api/portal/team/:id2/delete"],
  ["POST", "/api/portal/team/:id2/order"],
  ["PUT", "/api/portal/team/:id2/order"],
  ["POST", "/api/portal/team/:id2/update"],
  ["PUT", "/api/portal/team/:id2/update"],
  ["POST", "/api/portal/team/alerts/:id3/seen"],
  ["PUT", "/api/portal/team/alerts/:id3/seen"],
  ["POST", "/api/portal/team/cards"],
  ["PUT", "/api/portal/team/cards"],
  ["POST", "/api/portal/team/delete"],
  ["PUT", "/api/portal/team/delete"],
  ["POST", "/api/portal/team/fills"],
  ["PUT", "/api/portal/team/fills"],
  ["POST", "/api/portal/team/limits"],
  ["PUT", "/api/portal/team/limits"],
  ["POST", "/api/portal/team/rename"],
  ["PUT", "/api/portal/team/rename"],
  ["POST", "/api/portal/team/topups"],
  ["PUT", "/api/portal/team/topups"],
  ["POST", "/api/portal/trucks/:id2"],
  ["PUT", "/api/portal/trucks/:id2"],
  ["POST", "/api/portal/trucks/:id2/docs"],
  ["PUT", "/api/portal/trucks/:id2/docs"],
  ["POST", "/api/portal/trucks/:id2/expense-cap"],
  ["PUT", "/api/portal/trucks/:id2/expense-cap"],
  ["POST", "/api/portal/trucks/:id2/expenses"],
  ["PUT", "/api/portal/trucks/:id2/expenses"],
  ["POST", "/api/portal/trucks/:id2/trailer"],
  ["PUT", "/api/portal/trucks/:id2/trailer"],
  ["GET", "/api/parties"],
  ["GET", "/api/parties/:party"],
  ["GET", "/api/ledger"],
  ["GET", "/api/ledger/:ledger"],
  ["GET", "/api/operations"],
  ["GET", "/api/bol/RBOL-01"]
];

const IDS = { ':party': 'RPT-01', ':ledger': 'RTX-01' };
const STAFF = ['admin', 'exec', 'sales1', 'ops1', 'acc1', 'data1'];
// owners = الأدوار اللي المسار بتاعها (واحد منهم على الأقل لازم يوصله) · others = لازم يترفضوا
function rolesFor(p) {
  const fam = p.split('/')[2];
  if (fam === 'portal') return { owners: ['client1', 'owner1'], others: ['admin', 'ops1', 'drv1'] };
  if (fam === 'driver') return { owners: ['drv1'], others: ['admin', 'ops1', 'client1'] };
  return { owners: STAFF, others: ['client1', 'drv1'] };
}
const LEAK = /TST-[A-Z]+-?\d+|TDRV-\d+|TTRK-\d+/g;
const DENIED = [401, 403, 404];
const noRoute = (r) => r.status === 404 && /مسار غير موجود/.test(r.body);

// حد الطلبات (120 كتابة في الدقيقة) بيتصفّر كل دقيقة — بنقدّم الساعة دقيقة قبل كل مسار بدل ما نستنى
const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew;
// اعتماد القيد المالي محتاج تصريح مالي منفصل: الدور يوصل والرد FIN_NO_APPROVAL هو الصح من غير تصريح
const NEEDS_PERMIT = /^\/api\/ledger\/:id1\/(approve|reject|void)$/;

async function one(method, tpl) {
  skew += 61000;
  const p = tpl.replace(/:party|:ledger/g, m => IDS[m]).replace(/:id\d/g, 'NOPE-1');
  const { owners, others } = rolesFor(p); const bad = [];
  const check = (who, r) => {
    if (r.status >= 500) bad.push(who + ' 5xx=' + r.status);
    const leak = r.body.match(LEAK); if (leak) bad.push(who + ' تسريب ' + [...new Set(leak)].join(','));
    if (/"is_test":\s*"?1/.test(r.body)) bad.push(who + ' is_test:1');
  };
  const anon = await call(method, p, null); check('زائر', anon);
  if (!DENIED.includes(anon.status)) bad.push('زائر ' + anon.status);
  for (const who of others) { const r = await call(method, p, who); check(who, r); if (!DENIED.includes(r.status)) bad.push(who + ' ' + r.status + ' ' + r.body.slice(0, 60)); }
  const got = [];
  for (const who of owners) {
    let r = await call(method, p, who);
    if (r.status === 401) { await login(who); r = await call(method, p, who); }
    check(who, r); got.push([who, r]);
  }
  const fake = /:id\d/.test(tpl);
  // POST بجسم فاضي: 200 أو رفض تحقق. GET: 200 (أو 404 لكود مش موجود)
  const good = method === 'GET' ? [200].concat(fake ? [400, 404] : []) : [200, 400, 404, 409];
  if (!got.some(([, r]) => (good.includes(r.status) && !noRoute(r)) || (NEEDS_PERMIT.test(tpl) && r.status === 403 && /FIN_NO_APPROVAL/.test(r.body)))) bad.push('مفيش دور وصل: ' + got.map(([w, r]) => w + ' ' + r.status + ' ' + r.body.slice(0, 50)).join(' · '));
  ok(method + ' ' + tpl, !bad.length, bad.slice(0, 3).join(' | '));
}

// ---------- حالات النجاح ببيانات حقيقية ----------
const TRAILER = 'فرش (سطحة)';
async function send(method, p, who, body) {
  skew += 61000;
  const go = () => fetch(BASE + p, { method, headers: { 'x-requested-with': 'app', 'content-type': 'application/json', cookie: jar[who] }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
  let r = await go(); if (r.status === 401) { await login(who); r = await go(); }
  const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch (e) {}
  return { status: r.status, body: text, j };
}
// الشرط: 200، ومفيش تسريب تيست، ولو فيه check لازم الأثر يبان
async function good(name, method, p, who, body, check) {
  const r = await send(method, p, who, body);
  const leak = r.body.match(LEAK); let done = true; try { if (check && r.status === 200) done = !!check(r.j); } catch (e) { done = false; }
  ok('نجاح ' + name, r.status === 200 && !leak && done, who + ' ' + r.status + ' ' + (leak ? 'تسريب ' + leak[0] : r.body.slice(0, 140)));
  return r.j || {};
}
const row = (sql, ...a) => D.db.prepare(sql).get(...a);

async function success() {
  const C = 'client1', S = 'sup1', O = 'owner1';
  // ---- كشف الحساب: رحلة التيست (على العميل الحقيقي) ما تدخلش في السطور ولا الإجماليات ----
  D.db.exec("UPDATE operations SET c_rate=1000 WHERE code='ROP-01'");
  D.db.exec("UPDATE operations SET c_rate=777000 WHERE code='TST-OP-04'"); D.bump();
  for (const [who, url] of [[C, '/api/portal/statement'], ['admin', '/api/statement/RPT-01'], [C, '/api/portal/home'], [C, '/api/portal/collections'], [C, '/api/portal/credit-limit'], [C, '/api/portal/instalments']]) {
    const r = await send('GET', url, who);
    ok('أرقام من غير تيست: ' + who + ' ' + url, r.status === 200 && !/TST-|77[78][0-9]{3}/.test(r.body), r.status + ' ' + (r.body.match(/.{60}(TST-|77[78][0-9]{3}).{20}/) || [''])[0]);
  }
  { const r = await send('GET', '/api/portal/statement', C); const lines = r.j.lines || []; const sum = lines.reduce((s, l) => s + (+l.invoice || 0) - (+l.payment || 0), 0);
    // ---- شاشات الموظفين ----
    const bal = (r.j.totals || {}).balance;
    const pl = await send('GET', '/api/parties/RPT-01', 'admin');
    const prow = pl.j.row || pl.j.record || pl.j;
    ok('شاشة الطرف عند الموظف = رصيد البوابة', pl.status === 200 && Math.abs(+prow.balance - bal) < 0.01, pl.status + ' ' + prow.balance + ' / ' + bal);
    for (const url of ['/api/parties', '/api/aging', '/api/deficit', '/api/deficit?tab=collection', '/api/deficit/collection', '/api/dashboard']) {
      const x = await send('GET', url, 'admin');
      if (x.status === 404) continue;
      const hit = x.body.match(/.{50}(TST-OP|77[78][0-9]{3}).{20}/);
      console.log('  فحص ' + url + ' ' + x.status + ' ' + x.body.length);
      ok('شاشة موظف من غير تيست: ' + url, x.status === 200 && !hit, x.status + ' ' + (hit ? hit[0] : x.body.slice(0, 80)));
    }
    // قرار محمد: حساب العرض يشوف صفوف التيست، بس رصيد العميل الحقيقي رقم واحد — حتى لـadmin والعرض مفتوح
    D.db.prepare("DELETE FROM demo_pref WHERE username='admin'").run(); D.bump();
    const num = async (url) => { const z = await send('GET', url, 'admin'); return +((z.j.party || z.j.row || z.j.totals || z.j).balance); };
    ok('رصيد العميل لـadmin والعرض مفتوح', (await num('/api/statement/RPT-01')) === bal && (await num('/api/parties/RPT-01')) === bal);
    D.db.prepare("INSERT OR REPLACE INTO demo_pref (username, on_) VALUES ('admin', 0)").run(); D.bump();
    ok('الكشف بيجمع: آخر رصيد = مجموع السطور = رصيد الطرف', lines.length > 0 && Math.abs(lines[lines.length - 1].balance - sum) < 0.01 && Math.abs((r.j.totals || {}).balance - sum) < 0.01, JSON.stringify({ n: lines.length, sum, t: r.j.totals })); }
  // ---- حسابي ----
  await good('بياناتي', 'GET', '/api/portal/me', C);
  await good('تعديل بياناتي', 'PUT', '/api/portal/me', C, { name: 'عميل معدل' }, () => row("SELECT name FROM users WHERE username='client1'").name === 'عميل معدل');
  await good('طريقة الدفع', 'GET', '/api/portal/pay-method', C);
  await good('روابط السوشيال', 'POST', '/api/portal/social', C, { facebook: 'https://example.invalid/x' }, () => /example/.test(row("SELECT social FROM parties WHERE code='RPT-01'").social));
  const np = await good('قراءة تفضيلات الإشعارات', 'GET', '/api/portal/notif-prefs', C);
  await good('تفضيلات الإشعارات', 'POST', '/api/portal/notif-prefs', C, { key: (np.events || [{}])[0].key, on: false });
  // ---- الدفتر: أماكن وعناوين وأنواع بضاعة وطرق دفع ----
  await good('نوع بضاعة جديد', 'POST', '/api/portal/cargo-types', C, { name: 'نوع اختبار' }, () => !!row("SELECT 1 x FROM client_cargo_types WHERE party_code='RPT-01' AND name='نوع اختبار'"));
  await good('حذف نوع البضاعة', 'POST', '/api/portal/cargo-types/delete', C, { name: 'نوع اختبار' }, () => !row("SELECT 1 x FROM client_cargo_types WHERE party_code='RPT-01' AND name='نوع اختبار'"));
  for (const fam of ['places', 'book', 'addresses', 'pay-methods']) {
    const table = fam === 'pay-methods' ? 'client_pay_methods' : 'client_places';
    const add = fam === 'pay-methods' ? { kind: 'تحويل بنكي', label: 'حساب' } : { name: 'مكان ' + fam, label: 'مكان ' + fam, addr: 'القاهرة', line: 'القاهرة شارع ' + fam, lat: 30.05, lng: 31.23 };
    await good(fam + ' إضافة', 'POST', '/api/portal/' + fam, C, add);
    const last = row('SELECT id FROM ' + table + " WHERE party_code='RPT-01' ORDER BY id DESC LIMIT 1");
    const id = last ? last.id : 0;
    await good(fam + ' تعديل', 'POST', '/api/portal/' + fam + '/' + id + '/update', C, Object.assign({}, add, { label: 'معدل', name: 'معدل' }));
    await good(fam + ' حذف', 'POST', '/api/portal/' + fam + '/' + id + '/delete', C, {}, () => !row('SELECT 1 x FROM ' + table + ' WHERE id=?', id));
  }
  await good('مشروع جديد', 'POST', '/api/portal/projects', C, { name: 'مشروع اختبار' }, j => !!j.code);
  // ---- فريق المؤسسة ----
  const t = await good('موظف جديد', 'POST', '/api/portal/team', C, { name: 'موظف اختبار' }, j => j.id > 0 && j.pending === true);
  await good('تعديل الموظف', 'PUT', '/api/portal/team/' + t.id, C, { name: 'موظف معدل' }, () => row('SELECT name FROM users WHERE id=?', t.id).name === 'موظف معدل');
  await good('قايمة الفريق', 'GET', '/api/portal/team', C);
  // ---- البوالص ----
  await good('بوالصي', 'GET', '/api/portal/bols', C);
  await good('بوليصة واحدة', 'GET', '/api/portal/bols/RBOL-01', C);
  await good('موافقة على البوليصة', 'POST', '/api/portal/bols/RBOL-01/decision', C, { ok: true }, () => row("SELECT decision FROM bol_decisions WHERE bol_no='RBOL-01'").decision === 'approved');
  // ---- طلب نقل ----
  const order = { from_place: 'القاهرة', to_place: 'الإسكندرية', from_lat: 30.05, from_lng: 31.23, to_lat: 31.2, to_lng: 29.9, tons: 20, truck_type: 'تريلا', cargo: 'بضاعة', calc: 'بالوزن (طن)', weigh_tol: 0.003, pickup_mode: 'asap', unload_papers: 'نعم', ins_type: 'uninsured', pay_terms: 'advance', advance_pct: 30, unit: 'طن' };
  const dr = await good('مسودة طلب', 'POST', '/api/portal/requests/draft', C, {}, j => !!j.code);
  // الإعفاء للمسودة بس: الإرسال لسه بيطلب الإجباري
  const noUnit = Object.assign({}, order, { code: dr.code, to_place: 'طنطا', to_lat: 30.79, to_lng: 31.0, tons: 15 }); delete noUnit.unit;
  const rej = await send('POST', '/api/portal/requests', C, noUnit);
  ok('إرسال المسودة من غير وحدة مرفوض', rej.status === 400 && rej.body.includes('مطلوب') && row('SELECT status FROM offers WHERE code=?', dr.code).status === 'مسودة', rej.status + ' ' + rej.body.slice(0, 120));
  await good('إرسال المسودة كاملة', 'POST', '/api/portal/requests', C, Object.assign(noUnit, { unit: 'طن' }), j => j.code === dr.code && row('SELECT status FROM offers WHERE code=?', dr.code).status !== 'مسودة');
  const req = await good('طلب نقل جديد', 'POST', '/api/portal/requests', C, order, j => !!j.code);
  await good('عرض الطلب', 'GET', '/api/portal/order/' + req.code, C);
  await good('تعديل الطلب', 'PUT', '/api/portal/requests/' + req.code, C, { note: 'ملاحظة' });
  const req2 = await good('طلب للإلغاء', 'POST', '/api/portal/requests', C, Object.assign({}, order, { to_place: 'أسيوط', to_lat: 27.18, to_lng: 31.18, tons: 25 }), j => !!j.code);
  const keep = skew; skew = -61000;   // مهلة الإلغاء الذاتي بتتحسب من وقت الإنشاء الحقيقي — بنرجّع الساعة لوقتها للطلب ده
  await good('إلغاء الطلب', 'POST', '/api/portal/requests/' + req2.code + '/cancel', C, { reason: 'تجربة الإلغاء' });
  skew = keep;
  await good('بلاغ', 'POST', '/api/portal/reports', C, { type: 'مشكلة', details: 'تفاصيل بلاغ اختبار' });
  await good('إيصال دفع', 'POST', '/api/portal/payments', C, { amount: 100, method: 'تحويل بنكي', reason: 'دفعة مقدمة للاختبار', name: 'r.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' });
  for (const g of ['home', 'statement', 'collections', 'credit', 'credit-limit', 'dues', 'instalments', 'contracts', 'export', 'sessions', 'social-checks', 'addresses', 'pay-methods', 'book', 'places', 'cargo-types', 'projects'])
    await good('قراءة ' + g, 'GET', '/api/portal/' + g, C);
  // ---- المورد: شاحنات ----
  await good('سقف مصروف العربية', 'POST', '/api/portal/trucks/RTRK-04/expense-cap', O, { cap: 500 });
  await good('مصروف على العربية', 'POST', '/api/portal/trucks/RTRK-03/expenses', S, { date: new Date().toISOString().slice(0, 10), category: 'صيانة', amount: 100, details: 'زيت' });
  await good('ربط مقطورة', 'POST', '/api/portal/trucks/RTRK-03/trailer', S, { action: 'link', plate: 'ق ط ر 123', type: TRAILER });
  await good('كشف الوقود', 'GET', '/api/portal/fuel/statement', O);
  await good('رئيسية المالك', 'GET', '/api/portal/home', O);
  // ---- السواق ----
  await good('رئيسية السواق', 'GET', '/api/driver/home', 'drv1', null, j => j.driver.code === 'RDRV-01');
  await good('فلوس السواق', 'GET', '/api/driver/money', 'drv1');
  await good('مستنداتي', 'GET', '/api/driver/profile-docs', 'drv1');
  await good('دعوات الربط', 'GET', '/api/driver/invites', 'drv1');
  await good('الربط الحالي', 'GET', '/api/driver/link', 'drv1');
  await good('العربيات المتاحة', 'GET', '/api/driver/link/trucks', 'drv1');
  await good('استغاثة', 'POST', '/api/driver/sos', 'drv1', { note: 'اختبار', lat: 30.05, lng: 31.23 });
  await good('طلب ربط بعربية', 'POST', '/api/driver/link', 'drv1', { truck: 'RTRK-03' }, () => !!row("SELECT 1 x FROM driver_links WHERE driver='RDRV-01' AND truck='RTRK-03' AND status='pending'"));
  const lk = row("SELECT id FROM driver_links WHERE driver='RDRV-01' ORDER BY id DESC LIMIT 1") || { id: 0 };
  await good('المورد يوافق على الربط', 'POST', '/api/portal/links/' + lk.id + '/approve', S, {}, () => row('SELECT status FROM driver_links WHERE id=?', lk.id).status === 'active');
  await good('السواق يطلب فك الربط', 'POST', '/api/driver/link/' + lk.id + '/unlink', 'drv1', { reason: 'تجربة فك الربط' });
  await good('السواق يلغي طلب الفك', 'DELETE', '/api/driver/link/' + lk.id + '/unlink', 'drv1');
}

(async () => {
  fixture();
  const { server } = require('../server'); server.listen(process.env.PORT);
  await new Promise(r => setTimeout(r, 3200));
  for (const w of [...STAFF, 'client1', 'owner1', 'sup1', 'drv1']) await login(w);
  D.db.exec("UPDATE users SET totp_enabled=1 WHERE role NOT IN ('portal','driver','applicant','agent')");
  // المسارات اللي بتقفل الجلسة في الآخر
  const last = (r) => /account\/delete|logout|sessions/.test(r[1]) ? 1 : 0;
  for (const [m, p] of [...ROUTES].sort((a, b) => last(a) - last(b))) await one(m, p);
  await success();
  console.log('\nPASS: ' + T.pass + '   FAIL: ' + T.fail.length);
  T.fail.forEach(f => console.log('  ✗ ' + f));
  process.exit(T.fail.length ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(2); });
