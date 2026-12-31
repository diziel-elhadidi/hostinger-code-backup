'use strict';
// ============================================================================
// UJ-NOTIF-DEEP — الضغط على الإشعار لازم يفتح شاشة، مش يقف على '/'
//   القديم: الإشعارات اللي بتبعت بـurl='/' أو من غير كود كانت بتضيع عند الضغط
//   (مفيش هدف). الجديد: كل إشعار بيطلع ومعه هدف مفتوح (open) + رقمه (nid)،
//   و GET /api/notify/open?id= بيرجّع الهدف لأي إشعار للمستخدم نفسه.
//   node test/uj-notif-deep-link.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-notif-deep-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const N = require(path.join(ROOT, 'notify'));
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }
const uid = Number(db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,created_at) VALUES(?,?,?,?,?,1,?,?)").run('u-deep', 'مستخدم', 'operations', 's', 'h', '01000000072', D.now()).lastInsertRowid);

// ---------- ١) الهدف بيتحل من الرابط لما يكون حقيقي ----------
let t = N.openTarget({ url: '/client/#/shipment/OP-2026-001', ref_type: 'operations', ref_code: 'OP-2026-001' });
ok(t.deep === true && t.url === '/client/#/shipment/OP-2026-001', 'رابط حقيقي بيفضل زي ما هو', JSON.stringify(t));
ok(t.code === 'OP-2026-001', 'الكود بيطلع مع الهدف', t.code);

// ---------- ٢) url='/' + نوع: بنختار شاشة النوع ونحط الكود ----------
t = N.openTarget({ url: '/', ref_type: 'operations', ref_code: 'OP-9' });
ok(t.deep === false && t.url !== '/', 'إشعار مالوش رابط ما بيرجعش "/"', JSON.stringify(t));
ok(t.url.indexOf('/staff/#/operations') === 0, 'الهدف بقى شاشة العمليات', t.url);
ok(/\/OP-9$/.test(t.url), 'الكود اتضاف للهدف عشان يفتح النقلة نفسها', t.url);

// ---------- ٣) إشعار مالوش رابط ولا نوع: بيروح لمركز الإشعارات ----------
t = N.openTarget({ url: '/' });
ok(t.url === '/#/notifications', 'آخر حل: مركز الإشعارات (مفيش ضغطة على الفاضي)', t.url);

// ---------- ٤) الإشعارات الحقيقية بقت بتطلع بهدف ----------
N.notify([uid], { title: 'مهمة جديدة', body: 'اتسندت لك', url: '/', type: 'trip', kind: 'trip', ref_type: 'operations', ref_code: 'OP-DEEP-1' });
const row = db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uid);
const rt = N.openTarget(row);
ok(rt.deep === false && rt.url !== '/' && rt.url.includes('OP-DEEP-1'), 'الإشعار المتسجل بيحل لهدف شاشة العمليات بالنقلة', JSON.stringify(rt));

async function main() {
// ---------- ٥) راوت المفتوح بيرجّع الهدف لصاحب الإشعار بس ----------
let out = null, err = null;
const ctx = (u, qs) => ({ req: { headers: {}, url: '/api/notify/open' + (qs || ''), method: 'GET' }, res: {}, p: ['notify', 'open'], method: 'GET', u, url: new URL('http://local/api/notify/open' + (qs || '')), send: (res, code, payload) => { out = { code, payload }; return true; }, readBody: async () => ({}), bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m || 'forbidden'); e.status = 403; return e; }, nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; } });
try { await N.route(ctx({ id: uid, role: 'operations', username: 'u-deep' }, '?id=' + row.id)); } catch (e) { err = e; }
ok(!err && out && out.payload && out.payload.url && out.payload.nid === row.id, 'GET /api/notify/open بيرجّع الهدف ورقم الإشعار', err && err.message);
ok(out && out.payload && out.payload.code === 'OP-DEEP-1', 'الراوت بيرجّع كود الكيان', out && JSON.stringify(out.payload && out.payload.code));

// ---------- ٦) إشعار مستخدم تاني ما يتفتحش ----------
out = null; err = null;
const uid2 = Number(db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,created_at) VALUES(?,?,?,?,?,1,?,?)").run('u-deep2', 'تاني', 'operations', 's', 'h', '01000000073', D.now()).lastInsertRowid);
try { await N.route(ctx({ id: uid2, role: 'operations', username: 'u-deep2' }, '?id=' + row.id)); } catch (e) { err = e; }
ok(!!err && err.status === 404, 'إشعار حد تاني مش بيتفتح', err && err.status);

// ---------- ٧) من غير id ----------
out = null; err = null;
try { await N.route(ctx({ id: uid, role: 'operations', username: 'u-deep' }, '')); } catch (e) { err = e; }
ok(!!err && err.status === 400, 'من غير رقم إشعار بيترفض', err && err.status);

}
main().then(() => {
// ---------- ٨) الـpush بياخد رقم الإشعار (nid) — من الكود نفسه ----------
const src = fs.readFileSync(path.join(ROOT, 'notify.js'), 'utf8');
ok(/nid: nidOf\[s\.user_id\]/.test(src), 'الـpush بيتبعت ومعه nid بتاع صاحبه', '');
ok(/const open = openTarget\(/.test(src), 'كل إشعار بيحسب هدفه المفتوح وقت الإرسال', '');

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
});
