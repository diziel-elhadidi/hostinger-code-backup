'use strict';
// UJ-CLOSE-04-1 — بنود المنع: اللي بيمنع الإقفال هو المستندات الإجبارية لنوع العربية بس،
// والمستندات الزيادة والنزاع المفتوح مايمنعوش.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-g3aclose04-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok UJ-CLOSE-04-1: ' + l); } else { fail++; console.log('x UJ-CLOSE-04-1: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const D = require(path.join(ROOT, 'db'));
const CD = require(path.join(ROOT, 'closedocs'));
const DG = require(path.join(ROOT, 'docsgate'));
const code = (x) => (typeof x === 'string' ? x : (x && x.code));
const truck = code(D.insert('trucks', { head_plate: 'CL-1', type: 'تريلا', status: 'شغالة' }, 'test'));
const op = code(D.insert('operations', { truck, status: 'تم التسليم', start_date: '2026-12-02' }, 'test'));
const required = DG.requiredFor('تريلا');
ok('فيه مستندات إجبارية معرّفة لنوع العربية', Array.isArray(required) && required.length > 0, required);
const r1 = CD.review(op);
ok('قبل أي مستند: الإقفال ممنوع', r1.can_close === false, r1.why);
ok('بنود المنع ظاهرة بالاسم', Array.isArray(r1.blocking) && r1.blocking.length === required.length, r1.blocking);
for (const k of required) { try { D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES('trucks',?,?,'d.pdf','application/pdf',10,'x',?,'test')").run(truck, k, D.now()); } catch (e) { console.log('ATT_ERR', k, e.message); } }
try { D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES('trucks',?,?,'e.pdf','application/pdf',10,'x',?,'test')").run(truck, 'مستند زيادة', D.now()); } catch (e) { console.log('ATT_ERR2', e.message); }
D.db.prepare("UPDATE operations SET dispute_open=1, dispute_deadline='2026-12-30' WHERE code=?").run(op);
const r2 = CD.review(op);
ok('بعد المستندات الإجبارية: الإقفال مسموح', r2.can_close === true, { blocking: r2.blocking, why: r2.why });
ok('المستند الزيادة مش من بنود المنع', (r2.other || []).includes('مستند زيادة'), r2.other);
ok('النزاع المفتوح مايمنعش الإقفال', r2.dispute && r2.dispute.open === true && r2.can_close === true, r2.dispute_ar);
console.log('g3a-UJ-CLOSE-04-1: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
