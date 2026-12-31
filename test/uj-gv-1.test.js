'use strict';
// uj-gv-1.test.js — UJ-GV-1 «اجتماعات وقراراتها» (WP-27)
// الاجتماع بتاريخه ومحضره، قراراته على الاجتماع، ومايتعتمدش من غير محضر، وبعد الاعتماد بيتقفل.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const G = require(path.join(ROOT, 'govmeetings'));
const admin = { username: 'boss', role: 'admin' }, ops = { username: 'ops1', role: 'operations' };
const bad = (fn) => { try { fn(); return null; } catch (e) { return e; } };

let noDate = bad(() => G.create({ title: 'اجتماع' }, admin));
ok(noDate && /تاريخ/.test(noDate.message), 'اجتماع من غير تاريخ مرفوض', noDate && noDate.message);
let noTitle = bad(() => G.create({ date: '2026-12-20' }, admin));
ok(noTitle && /عنوان/.test(noTitle.message), 'اجتماع من غير عنوان مرفوض', noTitle && noTitle.message);
const m = G.create({ date: '2026-12-20', title: 'اجتماع الشركاء', attendees: 'محمد · شريك' }, admin);
ok(m.ok && m.id > 0 && m.status === 'مسودة', 'الاجتماع بيتسجل كمسودة', m);
let noMinutes = bad(() => G.approve(m.id, admin));
ok(noMinutes && /محضر/.test(noMinutes.message), 'اعتماد من غير محضر مرفوض', noMinutes && noMinutes.message);
let notAdmin = bad(() => G.approve(m.id, ops));
ok(notAdmin && notAdmin.status === 403, 'الاعتماد من الإدارة العليا بس (٤٠٣)', notAdmin && notAdmin.message);
D.db.prepare('UPDATE gov_meetings SET minutes=? WHERE id=?').run('اتفقوا على توزيع أرباح الربع', m.id);
const d1 = G.addDecision(m.id, { text: 'توزيع ٤٠٪ أرباح', owner: 'محمد', due: '2026-12-31' }, admin);
ok(d1.ok && d1.status === 'مفتوح', 'القرار بيتسجل على الاجتماع', d1);
const ap = G.approve(m.id, admin);
ok(ap.ok && ap.status === 'معتمد' && ap.approved_at, 'بعد المحضر الاعتماد بيمشي', ap);
ok(G.rowOf(m.id).approved_by === 'boss', 'ومين اعتمد متسجل', G.rowOf(m.id).approved_by);
let frozen = bad(() => G.addDecision(m.id, { text: 'قرار بعد الاعتماد' }, admin));
ok(frozen && /متقفل/.test(frozen.message), 'الاجتماع المعتمد متقفل — مفيش قرارات جديدة', frozen && frozen.message);
const again = G.approve(m.id, admin);
ok(again.already === true, 'اعتماد تاني = مفيش تكرار', again);
const all = G.list();
ok(all.length === 1 && all[0].decisions.length === 1, 'القايمة بترجع الاجتماع بقراراته', all.map((x) => x.decisions.length));
ok(G.decisionsOf(m.id)[0].text === 'توزيع ٤٠٪ أرباح' && G.decisionsOf(m.id)[0].due === '2026-12-31', 'القرار بنصه ومسؤوله وميعاده', G.decisionsOf(m.id)[0]);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
