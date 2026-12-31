'use strict';
// ============================================================================
// test/uj-org-7-perm-approval.test.js — UJ-ORG-7 «من يوافق على تغيير صلاحية»
//   قرار محمد ٢١ ديسمبر ٢٠٢٦: كل الصلاحيات مع المدير المسؤول، والشركاء بيشوفوا أرقام
//   مش قرارات ⇒ رئيس القسم بيقترح، والأدمن/المالك بيعتمد.
//   القياس على الكود الحقيقي: permchange.route بنداء حقيقي، والمنحة بتتنفذ في
//   admin_grants عن طريق itperms.grant الحقيقية.
//   التشغيل: node test/uj-org-7-perm-approval.test.js
// ============================================================================
const path = require('node:path'), os = require('node:os'), fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-permchange');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PC = require('../permchange');
const IP = require('../itperms');
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const forbid = (m) => Object.assign(new Error(m || 'ممنوع'), { status: 403 });

const call = async (p, method, u, body) => {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  try { const ret = await PC.route({ req: { url: '/api/' + p.join('/'), method }, res, p, method, u, send, readBody: async () => (body || {}), bad, forbid }); return { status: res.status, payload: res.payload, ret }; }
  catch (e) { return { status: e.status || 500, error: e.message, ret: null }; }
};

// مستخدمين حقيقيين في القاعدة
const mk = (un, role) => { D.db.prepare("INSERT INTO users(username,name,role,active,created_at) VALUES(?,?,?,1,?)").run(un, un, role, D.now()); return D.db.prepare('SELECT * FROM users WHERE username=?').get(un); };
const head = mk('dept_head1', 'ops_mgr');     // رئيس قسم
const adm = mk('admin1', 'admin');            // أدمن
const sales = mk('sales1', 'sales');          // دور مش إدارة
const target = mk('staff_target', 'operations');

(async () => {
  PC.ensure();

  // ١) رئيس القسم يقترح
  const p1 = await call(['perm-changes'], 'POST', head, { username: 'staff_target', section: 'health', days: 14, note: 'محتاج يدخل صفحة الأمان' });
  ok('رئيس القسم يقدر يقترح ⇒ ٢٠٠', p1.status === 200 && p1.payload && p1.payload.status === PC.PENDING, JSON.stringify(p1));
  const id = p1.payload && p1.payload.id;
  const row = D.db.prepare('SELECT * FROM perm_change_requests WHERE id=?').get(+id);
  ok('الاقتراح اتسجل «بانتظار الاعتماد» ومين اقترحه', !!row && row.status === PC.PENDING && row.proposed_by === 'dept_head1', JSON.stringify(row));

  // ٢) الاقتراح مش منحة: لسه مفيش صلاحية
  ok('قبل الاعتماد مفيش منحة فعلية', D.db.prepare("SELECT COUNT(*) c FROM admin_grants WHERE username='staff_target' AND section='health' AND revoked_at IS NULL").get().c === 0);

  // ٣) دور عادي مايقدرش يقترح ولا يعتمد
  const pNo = await call(['perm-changes'], 'POST', sales, { username: 'staff_target', section: 'health' });
  ok('دور مش إدارة مايقدرش يقترح ⇒ ٤٠٣', pNo.status === 403, JSON.stringify(pNo));
  const dNo = await call(['perm-changes', String(id), 'approve'], 'POST', sales, {});
  ok('دور مش إدارة مايقدرش يعتمد ⇒ ٤٠٣', dNo.status === 403, JSON.stringify(dNo));

  // ٤) صاحب الاقتراح مايعتمدش اقتراحه (أربع عيون)
  const self = await call(['perm-changes', String(id), 'approve'], 'POST', head, {});
  ok('صاحب الاقتراح مايعتمدش لنفسه ⇒ ٤٠٣', self.status === 403, JSON.stringify(self));

  // ٥) الأدمن يعتمد ⇒ المنحة بتتنفذ فعلاً
  const okd = await call(['perm-changes', String(id), 'approve'], 'POST', adm, {});
  ok('اعتماد الأدمن ⇒ ٢٠٠ «معتمد»', okd.status === 200 && okd.payload && okd.payload.status === PC.OK, JSON.stringify(okd));
  const g = D.db.prepare("SELECT * FROM admin_grants WHERE username='staff_target' AND section='health' AND revoked_at IS NULL").get();
  ok('المنحة اتعملت في admin_grants', !!g && +g.expires_at > Date.now(), JSON.stringify(g && { by: g.granted_by, exp: g.expires_at }));
  ok('المنحة مسجلة باسم اللي اعتمد', !!g && String(g.granted_by) === 'admin1', g && g.granted_by);
  ok('الصفة بقت شغالة فعلًا (itperms.has)', IP.has({ username: 'staff_target', role: 'operations' }, 'health') === true);
  const st = D.db.prepare('SELECT status, decided_by FROM perm_change_requests WHERE id=?').get(+id);
  ok('الاقتراح بقى «معتمد» ومين قرر متسجل', st.status === PC.OK && st.decided_by === 'admin1', JSON.stringify(st));
  const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='perm_change_approved' AND code='staff_target'").get().c;
  ok('القرار متسجل في audit', aud >= 1, aud);

  // ٦) إعادة الاعتماد مرفوضة، والرفض محتاج سبب
  const again = await call(['perm-changes', String(id), 'approve'], 'POST', adm, {});
  ok('إعادة الاعتماد ⇒ ٤٠٠', again.status === 400, JSON.stringify(again));
  const p2 = await call(['perm-changes'], 'POST', head, { username: 'staff_target', section: 'actlog', days: 7 });
  const id2 = p2.payload && p2.payload.id;
  const rejNo = await call(['perm-changes', String(id2), 'reject'], 'POST', adm, {});
  ok('رفض من غير سبب ⇒ ٤٠٠', rejNo.status === 400, JSON.stringify(rejNo));
  const rej = await call(['perm-changes', String(id2), 'reject'], 'POST', adm, { note: 'مش محتاج القسم ده دلوقتي' });
  ok('رفض بسبب ⇒ ٢٠٠ «مرفوض»', rej.status === 200 && rej.payload.status === PC.NO, JSON.stringify(rej));
  ok('الرفض مايمنحش أي صلاحية', D.db.prepare("SELECT COUNT(*) c FROM admin_grants WHERE username='staff_target' AND section='actlog' AND revoked_at IS NULL").get().c === 0);

  // ٧) قسم المالك-فقط مايتقترحش
  const own = await call(['perm-changes'], 'POST', head, { username: 'staff_target', section: IP.OWNER_ONLY[0] });
  ok('قسم المالك-فقط مايتقترحش ⇒ ٤٠٠', own.status === 400, JSON.stringify(own));

  // ٨) القايمة: الأدمن يشوف الكل، رئيس القسم يشوف اللي اقترحه
  const la = await call(['perm-changes'], 'GET', adm);
  ok('الأدمن يشوف كل الاقتراحات وcan_decide', la.status === 200 && la.payload.rows.length >= 2 && la.payload.can_decide === true, JSON.stringify(la.payload && { n: la.payload.rows.length, d: la.payload.can_decide }));
  const lh = await call(['perm-changes'], 'GET', head);
  ok('رئيس القسم يشوف اللي اقترحه ومش بيقرر', lh.status === 200 && lh.payload.rows.every((r) => r.proposed_by === 'dept_head1') && lh.payload.can_decide === false, JSON.stringify(lh.payload && { n: lh.payload.rows.length, d: lh.payload.can_decide }));

  // ٩) الشاشة: البطاقة موجودة، جوه #/itperms، ومربوطة بالمسارات الحقيقية
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok('بطاقة تغيير الصلاحيات موجودة في الواجهة', APP.indexOf('function permChangesCard') > 0);
  ok('البطاقة بترسم جوه #/itperms', /main\.appendChild\(permChangesCard\(\)\);/.test(APP));
  ok('البطاقة بتبعت الاقتراح على perm-changes', /api\('perm-changes', \{ method: 'POST'/.test(APP));
  ok('البطاقة بتعتمد وترفض على المسارين', /perm-changes\/' \+ r\.id \+ '\/approve'/.test(APP) && /perm-changes\/' \+ r\.id \+ '\/reject'/.test(APP));
  ok('الراوتر بيفتح الشاشة لمدراء الأقسام مش للمالك بس', /k === 'itperms' && \(S\.meta\.user\.is_owner \|\| \['admin', 'executive'\]\.includes\(S\.meta\.user\.role\) \|\| PERM_MGRS\.includes/.test(APP));
  ok('القايمة بترجّع الأقسام القابلة للاقتراح', Array.isArray(la.payload.sections) && la.payload.sections.length > 0 && la.payload.sections.every((x) => !x.owner_only), JSON.stringify(la.payload.sections && la.payload.sections.slice(0, 2)));

  console.log('\nUJ-ORG-7: ' + pass + ' ok / ' + fail + ' bad');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH :: ' + (e && e.stack || e)); process.exit(1); });
