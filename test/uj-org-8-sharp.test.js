'use strict';
// uj-org-8-sharp.test.js — UJ-ORG-8 «سجل تغييرات الصلاحيات»: السجل بيسجل «من إيه» مش الجديد بس.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-org8-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const P = require(path.join(ROOT, 'itperms'));
D.db.prepare("INSERT INTO users (username,name,role,salt,hash,active,must_change) VALUES ('adm8','أدمن','admin','s','h',1,0)").run();
const g1 = P.grant('owner', 'adm8', 'backup', 30);
ok(g1 && g1.ok, 'المنحة الأولى اتعملت', g1);
const first = D.db.prepare("SELECT detail FROM audit WHERE action='it_grant' ORDER BY id DESC LIMIT 1").get();
const d1 = first ? JSON.parse(first.detail) : {};
ok(d1 && d1.from === null && !!d1.to, 'المنحة الأولى: from = null و to موجود', d1);
const g2 = P.grant('owner', 'adm8', 'backup', 60);
ok(g2 && g2.ok, 'التجديد اتعمل', g2);
const second = D.db.prepare("SELECT detail FROM audit WHERE action='it_grant' ORDER BY id DESC LIMIT 1").get();
const d2 = second ? JSON.parse(second.detail) : {};
ok(!!d2.from, 'التجديد سجّل «من إيه» — from مش null', d2);
ok(!!d2.from && !!d2.to && Date.parse(d2.to) > Date.parse(d2.from), 'from = انتهاء المنحة القديمة و to أبعد منه', d2);
const rows = P.list().rows.filter((r) => r.username === 'adm8' && r.section === 'backup');
ok(rows.filter((r) => r.active).length === 1, 'منحة شغالة واحدة بس بعد التجديد', rows.map((r) => r.active));
ok(P.has({ username: 'adm8', role: 'admin' }, 'backup') === true, 'has() بتقرا المنحة الشغالة', null);
const rv = P.revoke('owner', rows.find((r) => r.active).id);
ok(rv && rv.ok, 'السحب اتعمل', rv);
ok(P.has({ username: 'adm8', role: 'admin' }, 'backup') === false, 'بعد السحب has() بقت false', null);
const rvAudit = D.db.prepare("SELECT detail FROM audit WHERE action='it_revoke' ORDER BY id DESC LIMIT 1").get();
ok(!!rvAudit && JSON.parse(rvAudit.detail).section === 'backup', 'سحب المنحة مسجّل بقسمه', rvAudit && rvAudit.detail);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
