'use strict';
// CUSTODY-ROW-E2E — العهدة من أولها لآخرها على قاعدة نظيفة:
//   نقلة has_custody='نعم' + مكان تحميل ⇒ سجل عهدة بيتخلق تلقائي بالحقول كلها (مكان، جهة، مبلغ، نقلة)
//   ⇒ إقرار العميل بيتحفظ في custody_acks وبيتنسخ على operations.custody_client_ack
//   ⇒ إقرار السواق كمان ⇒ الإقرار التاني بلا استبدال صريح بيرجع 409.
// الغرض: نتأكد إن العهود اللي بُنيت عليها شاشات الليلة ليها صف حقيقي، مش كود بيدور على عمود مش موجود.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-g3acuste2e-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok CUSTODY-ROW-E2E: ' + l); } else { fail++; console.log('x CUSTODY-ROW-E2E: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const D = require(path.join(ROOT, 'db'));
const code = (x) => (typeof x === 'string' ? x : (x && x.code));
const CF = require(path.join(ROOT, 'custodyflow'));
require(path.join(ROOT, 'custodyack')).ensure();
const cnt = (sql, ...a) => { try { return D.db.prepare(sql).get(...a).c; } catch (e) { return -1; } };

const cl = code(D.insert('parties', { name: 'عميل عهدة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' }, 'test'));
const place = 'PL-E2E-1';
D.db.prepare("INSERT INTO places(code,name,kind,active,created_at) VALUES(?,?,?,1,?)").run(place, 'مستودع العبور', 'مستودع', D.now());
const of = code(D.insert('offers', { date: '2026-12-02', client: cl, from_place: 'العبور', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد' }, 'test'));
const op = code(D.insert('operations', { offer: of, status: 'في الطريق', start_date: '2026-12-02', has_custody: 'نعم', approval: 'معتمد', from_place_id: place }, 'test'));

ok('قاعدة نظيفة: مفيش أي صف عهدة قبل', cnt('SELECT COUNT(*) c FROM custody') === 0, cnt('SELECT COUNT(*) c FROM custody'));
let id = null, err = null;
try { id = CF.ensureRecord(op, 'test'); } catch (e) { err = e; }
ok('ensureRecord مابيرميش', !err, err && err.message);
ok('اتعمل صف عهدة واحد بالظبط', cnt('SELECT COUNT(*) c FROM custody WHERE operation=?', op) === 1, cnt('SELECT COUNT(*) c FROM custody WHERE operation=?', op));
const row = (() => { try { return D.db.prepare('SELECT * FROM custody WHERE operation=?').get(op); } catch (e) { return null; } })();
ok('الصف مربوط بالنقلة', !!row && String(row.operation) === String(op), row && row.operation);
ok('جهة العهدة «العميل فقط»', !!row && String(row.side || '') === 'العميل فقط', row && row.side);
ok('المبلغ صفر (عهدة معلنة بلا التزام مالي)', !!row && Number(row.amount) === 0, row && row.amount);
ok('مكان العهدة = مكان التحميل من places', !!row && String(row.custody_place || '') === 'مستودع العبور', row && row.custody_place);
ok('مصدر المكان مسجّل', !!row && String(row.custody_place_source || '') === 'النقلة', row && row.custody_place_source);
ok('الصف مش مكرر لو ندهنا تاني', (() => { CF.ensureRecord(op, 'test'); return cnt('SELECT COUNT(*) c FROM custody WHERE operation=?', op) === 1; })(), cnt('SELECT COUNT(*) c FROM custody WHERE operation=?', op));

// إقرار العميل: بيتحفظ ويتنسخ على النقلة
let aErr = null;
try { CF.recordClientAck(op, { mode: 'electronic', signer_kind: 'client', signer_name: 'محمد العميل', signer_role: 'العميل', by_user: 'test' }); } catch (e) { aErr = e; }
ok('إقرار العميل اتسجل', !aErr, aErr && aErr.message);
ok('صف في custody_acks للعميل', cnt("SELECT COUNT(*) c FROM custody_acks WHERE operation=? AND party='client' AND COALESCE(void,0)=0", op) === 1, cnt("SELECT COUNT(*) c FROM custody_acks WHERE operation=? AND party='client'", op));
const mirrorC = (() => { try { return D.db.prepare('SELECT custody_client_ack FROM operations WHERE code=?').get(op); } catch (e) { return null; } })();
ok('operations.custody_client_ack اتنسخ', !!mirrorC && !!String(mirrorC.custody_client_ack || '').trim(), mirrorC);

// إقرار السواق
let dErr = null;
try { CF.recordDriverAck(op, { mode: 'electronic', signer_kind: 'driver', signer_name: 'سواق', signer_role: 'السواق', by_user: 'test' }); } catch (e) { dErr = e; }
ok('إقرار السواق اتسجل', !dErr, dErr && dErr.message);
const mirrorD = (() => { try { return D.db.prepare('SELECT custody_driver_ack FROM operations WHERE code=?').get(op); } catch (e) { return null; } })();
ok('operations.custody_driver_ack اتنسخ', !!mirrorD && !!String(mirrorD.custody_driver_ack || '').trim(), mirrorD);

// إقرار مكرر بلا استبدال = 409
let dup = null;
try { CF.recordClientAck(op, { mode: 'electronic', signer_kind: 'client', signer_name: 'حد تاني', signer_role: 'العميل', by_user: 'test' }); } catch (e) { dup = e; }
ok('الإقرار المكرر بيرجع 409', !!dup && (dup.status === 409 || dup.code === 'CUSTODY_ACK_EXISTS'), dup && { status: dup.status, code: dup.code });
ok('الإقرار الأصلي ماتغيرش', cnt("SELECT COUNT(*) c FROM custody_acks WHERE operation=? AND party='client' AND COALESCE(void,0)=0", op) === 1, cnt("SELECT COUNT(*) c FROM custody_acks WHERE operation=? AND party='client'", op));
console.log('g3a-CUSTODY-ROW-E2E: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
