'use strict';
// CUSTODY-RECORD-NEVER-CREATED — السجل التلقائي للعهدة مابيتخلقش أبدًا:
// custodyflow.ensureRecord بيعمل SELECT على operations.from_place، والعمود ده مش موجود في السكيما
// (الموجود from_place_id و to_place_id)، فالاستعلام بيرمي والكاش بيرجّع null بهدوء.
// النتيجة: نقلة عليها has_custody='نعم' من غير سجل عهدة يدوي ⇒ أي إقرار عميل بيرمي «مفيش سجل عهدة ساري».
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-g3acustrec-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok CUSTODY-RECORD-NEVER-CREATED: ' + l); } else { fail++; console.log('x CUSTODY-RECORD-NEVER-CREATED: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const D = require(path.join(ROOT, 'db'));
const code = (x) => (typeof x === 'string' ? x : (x && x.code));
const cl = code(D.insert('parties', { name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' }, 'test'));
const of = code(D.insert('offers', { date: '2026-12-02', client: cl, from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد' }, 'test'));
const op = code(D.insert('operations', { offer: of, status: 'في الطريق', start_date: '2026-12-02', has_custody: 'نعم', approval: 'معتمد' }, 'test'));
const CF = require(path.join(ROOT, 'custodyflow'));
require(path.join(ROOT, 'custodyack')).ensure();
let id = null, err = null;
try { id = CF.ensureRecord(op, 'test'); } catch (e) { err = e; }
ok('ensureRecord مابيرميش', !err, err && err.message);
ok('السجل التلقائي اتخلق على نقلة has_custody=نعم', !!id, { returned: id });
const rows = (() => { try { return D.db.prepare('SELECT COUNT(*) c FROM custody WHERE operation=?').get(op).c; } catch (e) { return -1; } })();
ok('صف عهدة فعلي في الجدول', rows > 0, rows);
let ackErr = null;
try { CF.recordClientAck(op, { mode: 'electronic', signer_kind: 'client', signer_name: 'محمد العميل', signer_role: 'العميل', by_user: 'test' }); } catch (e) { ackErr = e; }
ok('إقرار العميل بيمشي على النقلة دي', !ackErr, ackErr && ackErr.message);
const SRC = fs.readFileSync(path.join(ROOT, 'custodyflow.js'), 'utf8');
ok('الاستعلام بيقرا from_place_id (العمود الموجود) مش from_place', /SELECT code, status, has_custody, from_place_id/.test(SRC) && !/SELECT code, status, has_custody, from_place,/.test(SRC), (SRC.match(/SELECT code, status, has_custody[^']*/) || [''])[0]);
console.log('g3a-CUSTODY-RECORD-NEVER-CREATED: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
