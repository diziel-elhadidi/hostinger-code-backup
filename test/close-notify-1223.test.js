'use strict';
// ============================================================================
// CLOSE-NOTIFY-1223 — إشعار إقفال العميل (قرار محمد ٢٠٢٦-١٢-٢٣)
//   العيب: الإشعار كان متوصّل بمسار تغيير الحالة بس. القفل التلقائي (weighmatch.autoLock)
//   كان بينادي NT.party(o.client) وo صف عمليات خام — operations مالهاش عمود client —
//   فالقائمة كانت فاضية والعميل ما وصلهوش حاجة. الدليل على برود: صفر إشعارات stage_close
//   مقابل ١٢ نقلة مقفولة.
//   الإصلاح: tripClosed() مسار واحد للتنبيه، وautoLock بيناديها بالعميل من compute.
//   node test/close-notify-1223.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-close-1223-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const stubMod = (mod, exp) => { try { const p = require.resolve(path.join(ROOT, mod)); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; } catch (e) {} };
stubMod('envguard', { ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stubMod('procsafe', { alert: () => {}, note: () => {}, warn: () => {} });

const D = require(path.join(ROOT, 'db'));
const NT = require(path.join(ROOT, 'notify'));
const db = D.db;
const mkUser = (name, role, party) => { const h = D.hashPw('pw'); return Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid); };
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-9','عميل ٩','عميل مباشر','نشط','معتمد')").run();
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-9','مورد ٩','مورد','نشط','معتمد')").run();
const uClient = mkUser('cl9', 'portal', 'CL-9');
const uSupplier = mkUser('sp9', 'portal', 'SP-9');
const uOps = mkUser('ops9', 'ops_mgr');

const rowsFor = (uid) => db.prepare('SELECT * FROM notifications WHERE user_id=?').all(uid);
const O = { client: 'CL-9', supplier: 'SP-9', from_place: 'القاهرة', to_place: 'أسوان' };

// ١) الدالة متصدّرة
ok(typeof NT.tripClosed === 'function', '١) notify.js بيصدّر tripClosed');

// ٢) العميل بياخد إشعار إقفال
NT.tripClosed('OP-9', O, null);
const c1 = rowsFor(uClient);
ok(c1.length === 1, '٢) العميل وصله إشعار واحد', String(c1.length));
ok(c1.length && c1[0].kind === 'stage_close' && c1[0].ref_code === 'OP-9' && c1[0].tag === 'close-OP-9', '٣) الإشعار مسجل بنوع stage_close ومرجع النقلة', c1.length ? [c1[0].kind, c1[0].ref_code, c1[0].tag].join('|') : '');
ok(c1.length && /رحلتك اتقفلت/.test(c1[0].title), '٤) العنوان نص العميل', c1.length ? c1[0].title : '');
ok(c1.length && !/[0-9]/.test(String(c1[0].body || '').replace(/OP-9/g, '')), '٥) جسم الإشعار مافيهوش أرقام مالية', c1.length ? c1[0].body.slice(0, 60) : '');
ok(c1.length && !!String(c1[0].title_en || '').trim() && !!String(c1[0].body_en || '').trim(), '٦) فيه نسخة إنجليزية');

// ٣) المورد ما وصلهوش
ok(rowsFor(uSupplier).length === 0, '٧) المورد ما وصلهوش إشعار إقفال');

// ٤) اللي عمل الحركة مايوصلهوش
db.prepare('DELETE FROM notifications WHERE id>0').run();
NT.tripClosed('OP-9', O, { id: uClient });
ok(rowsFor(uClient).length === 0, '٨) اللي عمل الحركة ما وصلهوش');

// ٥) من غير عميل معروف: صفر بدل ما يرمي
db.prepare('DELETE FROM notifications WHERE id>0').run();
let threw = null; let r5 = null;
try { r5 = NT.tripClosed('OP-9', { client: '' }, null); } catch (e) { threw = e; }
ok(!threw && r5 === 0, '٩) طرف من غير حساب بوابة: صفر ومفيش كسر', threw ? threw.message : String(r5));

// ٦) الربط: autoLock بينادي tripClosed (حارس ربط — بيفشل لو النداء اتشال)
const wsrc = fs.readFileSync(path.join(ROOT, 'weighmatch.js'), 'utf8');
const ai = wsrc.indexOf('function autoLock(');
const seg = ai >= 0 ? wsrc.slice(ai, wsrc.indexOf('return done;', ai)) : '';
ok(ai >= 0 && seg.indexOf('NT.tripClosed(') >= 0, '١٠) القفل التلقائي بينادي tripClosed جوه autoLock');
ok(seg.indexOf('NT.party(_oc && _oc.client)') >= 0, '١١) autoLock بياخد العميل من compute مش من صف العمليات');

// ٧) ومسار تغيير الحالة لسه بينادي نفس الدالة (مفيش نسختين من النص)
const nsrc = fs.readFileSync(path.join(ROOT, 'notify.js'), 'utf8');
ok(nsrc.indexOf('if (closed) sent += tripClosed(') >= 0, '١٢) مسار تغيير الحالة بيستخدم نفس الدالة');

console.log((fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
