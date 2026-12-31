'use strict';
// ============================================================================
// P40 · VENDOR-APPROVAL-BEFORE-ACTIVE-UI — شاشة اعتماد المزود قبل التشغيل
// الشاشة بتتقري بـjsdom على سيرفر حقيقي في-العملية، والفحص سلوكي:
//   مين يشوف القائمة · مين يقدر يعتمد · الرفض بلا سبب مرفوض · الاعتماد بينقل الحالة لنشط.
//   node test/VENDOR-APPROVAL-BEFORE-ACTIVE-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vapprui');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (username, role) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified) VALUES(?,?,1,?,?,?,1)').run(username, role, username, salt, hash); return username; };
const ADMIN = mkUser('adm1490', 'admin');
const VENDOR = mkUser('01001119771', 'portal');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval,phone,created_at) VALUES('SP-UI1','مزود أول','مورد','غير نشط','بانتظار الموافقة','01000000001','2026-12-21 09:00:00')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval,phone,created_at) VALUES('SP-UI2','مزود تاني','مورد','غير نشط','بانتظار الموافقة','01000000002','2026-12-29 09:00:00')").run();
// مزود تاني **معتمد ونشط** (عشان الجلسة تفتح) — بند التحقق إنه مايعتمدش غيره
D.db.prepare("INSERT INTO parties(code,name,type,status,approval,phone,created_at) VALUES('SP-UI3','مزود معتمد','مورد','نشط','معتمد','01000000003','2026-12-01 09:00:00')").run();
D.db.prepare("UPDATE users SET party='SP-UI3' WHERE username=?").run(VENDOR);

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'approval.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'approval.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };

// يفتح الشاشة بجلسة مستخدم معيّن: fetch بيتحوّل لنداء حقيقي على السيرفر بنفس الكوكي
async function open(username) {
  const lg = await call('POST', '/api/login', { body: { username, password: PW } });
  const ck = cookieOf(lg);
  if (lg.status !== 200) console.log('  (تنبيه: دخول ' + username + ' رجع ' + lg.status + ' — ' + String(lg.body).slice(0, 120) + ')');
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/approval.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { body = null; }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({
      ok: r.status >= 200 && r.status < 300, status: r.status,
      text: () => Promise.resolve(String(r.body == null ? '' : r.body)),
    }));
  };
  dom.window.eval(JS);
  await new Promise((res) => setTimeout(res, 60));
  return { dom, doc: dom.window.document, ck, win: dom.window };
}
const rowsOf = (doc) => Array.from(doc.querySelectorAll('.vrow'));
const codeOf = (row) => row.getAttribute('data-code');

server.listen(0, '127.0.0.1', async () => {
  try {
    // ١) الإدارة: بتشوف المزودين تحت المراجعة
    const A = await open(ADMIN);
    const rows = rowsOf(A.doc);
    ok(rows.length === 2, '١) الإدارة بتشوف المزودين الاتنين تحت المراجعة', rows.length);
    ok(rows.map(codeOf).sort().join(',') === 'SP-UI1,SP-UI2', '٢) الصفوف بأكواد المزودين الصح', rows.map(codeOf).join(','));
    ok(/مستني \d+ يوم/.test(A.doc.body.textContent), '٣) الشاشة بتعرض مدة الانتظار بالأيام', (A.doc.querySelector('.vrow .vmeta:nth-of-type(2)') || {}).textContent);

    // ٤) الاعتماد من الشاشة: بيغير الحالة على السيرفر ويشيل الصف
    const btn = rows.find((r) => codeOf(r) === 'SP-UI1').querySelector('[data-act="approve"]');
    btn.click();
    await new Promise((res) => setTimeout(res, 120));
    const st1 = D.db.prepare("SELECT approval,status FROM parties WHERE code='SP-UI1'").get();
    ok(st1.approval === 'معتمد' && st1.status === 'نشط', '٤) الاعتماد من الشاشة ⇒ معتمد ونشط على السيرفر', JSON.stringify(st1));
    ok(!rowsOf(A.doc).some((r) => codeOf(r) === 'SP-UI1'), '٥) الصف اتشال من القائمة بعد الاعتماد', rowsOf(A.doc).map(codeOf).join(','));
    ok(/تم اعتماد SP-UI1/.test(A.doc.getElementById('msg').textContent), '٦) رسالة نجاح واضحة للمستخدم', A.doc.getElementById('msg').textContent);

    // ٧) الرفض بلا سبب: مرفوض ومفيش تغيير
    const row2 = rowsOf(A.doc).find((r) => codeOf(r) === 'SP-UI2');
    row2.querySelector('[data-act="reject"]').click();
    await new Promise((res) => setTimeout(res, 40));
    row2.querySelector('[data-role="reason"]').value = 'قصير';
    row2.querySelector('[data-act="reject-confirm"]').click();
    await new Promise((res) => setTimeout(res, 120));
    const st2 = D.db.prepare("SELECT approval FROM parties WHERE code='SP-UI2'").get();
    ok(st2.approval === 'بانتظار الموافقة', '٧) رفض بسبب قصير ⇒ مفيش تغيير في الحالة', JSON.stringify(st2));
    ok(/٥ حروف/.test(A.doc.getElementById('msg').textContent), '٨) الشاشة بتوضح إن السبب لازم ٥ حروف على الأقل', A.doc.getElementById('msg').textContent);

    // ٩) الرفض بسبب سليم
    const row2b = rowsOf(A.doc).find((r) => codeOf(r) === 'SP-UI2');
    row2b.querySelector('[data-role="reason"]').value = 'السجل التجاري منتهي';
    row2b.querySelector('[data-act="reject-confirm"]').click();
    await new Promise((res) => setTimeout(res, 120));
    const st3 = D.db.prepare("SELECT approval,status,approval_note FROM parties WHERE code='SP-UI2'").get();
    ok(st3.approval === 'مرفوض' && st3.status === 'غير نشط' && /السجل التجاري منتهي/.test(String(st3.approval_note || '')), '٩) الرفض بسبب سليم ⇒ مرفوض + غير نشط + السبب مسجّل', JSON.stringify(st3));

    // ١٠) حساب المزود نفسه: مفيش قائمة ومفيش أزرار، والنداء نفسه بيترفض
    const V = await open(VENDOR);
    ok(V.ck && V.ck.length > 0, '١٠) دخول المزود المعتمد بجلسة حقيقية', String(V.ck).slice(0, 20));
    ok(rowsOf(V.doc).length === 0, '١١) حساب المزود مش بيشوف أي صف في شاشة الاعتماد', rowsOf(V.doc).length);
    const vcall = await call('POST', '/api/admin/vendors/SP-UI2/approve', { cookie: V.ck, body: {} });
    ok(vcall.status === 403, '١٢) سلوكيًا: حساب المزود مايعتمدش حتى لو نادى الـAPI مباشرة (٤٠٣)', vcall.status + ' ' + String(vcall.body).slice(0,80));
    ok(!V.doc.querySelector('[data-act="approve"]'), '١٣) مفيش زرار اعتماد معروض لحساب المزود');

    // ١٣) الشاشة موجودة ومربوطة بملفها (مش شاشة وهمية)
    ok(fs.existsSync(path.join(ROOT, 'private', 'vendor', 'approval.html')) && /vendor\/approval\.js/.test(HTML), '١٤) الصفحة موجودة وبتحمّل سكربتها', 'private/vendor/approval.html');
    // ١٥) الصفحة نفسها بتتقدم من السيرفر (مش ملف على الرف بس)
    const pg = await call('GET', '/vendor/approval.html', { cookie: A.ck });
    ok(pg.status === 200 && /اعتماد المزودين/.test(String(pg.body)), '١٥) السيرفر بيقدّم الشاشة فعلاً', pg.status);
    const js = await call('GET', '/vendor/approval.js', { cookie: A.ck });
    ok(js.status === 200 && /admin\/vendors/.test(String(js.body)), '١٦) وملف السكربت بيتم تحميله بنفس المسار', js.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-APPROVAL-BEFORE-ACTIVE-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
