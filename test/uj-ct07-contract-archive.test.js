'use strict';
// ============================================================================
// بند UJ-CT-07 — أرشفة العقد الموقّع
//   node test/uj-ct07-contract-archive.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-ct07-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
try { D.db.exec(`CREATE TABLE IF NOT EXISTS client_contracts(id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT, kind TEXT, from_place TEXT, to_place TEXT, status TEXT, price REAL, price_cur TEXT, price_basis TEXT, total_price REAL, contract_no TEXT, valid_until TEXT, price_at TEXT, price_note TEXT, ops_terms TEXT, ins_type TEXT, cargo_value REAL, ins_rate REAL, ins_premium REAL, price_by TEXT, created_at TEXT)`); } catch (e) { }
const CS = require(path.join(ROOT, 'contractsign'));
const CA = require(path.join(ROOT, 'contractarchive'));
CS.ensure(); CA.ensure();
const now = D.now();

D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('C-AR', 'عميل أرشيف', 'عميل', 'نشط', now);
const uC = D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,party,created_at) VALUES(?,?,?,?,?,1,?,?)").run('car', 'العميل', 'portal', 's', 'h', 'C-AR', now);
const client = { id: uC.lastInsertRowid, username: 'car', role: 'portal', party: 'C-AR' };
const staff = { id: 77, username: 'sales7', role: 'sales' };
const stranger = { id: 78, username: 'other', role: 'portal', party: 'C-OTHER' };

function newContract(no, price) {
  // client_contracts.kind عمود NOT NULL في السكيما الحقيقية، وكل كتابات الكود بتحطه
  // (salesquotes.js:459 · reqquote.js:79 · portal.js:1582 · transportplans.js:448) — الفيكستشر كان ناقصه.
  const r = D.db.prepare(`INSERT INTO client_contracts(party_code,kind,from_place,to_place,status,price,price_cur,price_basis,total_price,contract_no,valid_until,price_at,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('C-AR', 'trip', 'القاهرة', 'أسوان', 'بانتظار العميل', price, 'EGP', 'trip', price, no, '2027-01-31', now, now);
  return r.lastInsertRowid;
}
function codeFor(contractId) {
  const note = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(client.id);
  return (String(note && note.body || '').match(/(\d{6})/) || [])[1];
}

D.setSetting('contract_sign', { code_ttl_min: 10 });
const cid = newContract('CTR-AR-0001', 20000);
const st = CS.start(cid, client, { ip: '41.33.2.2' });
const code = codeFor(cid);
const signed = CS.sign(cid, { full_name: 'محمد أحمد', code }, client, { ip: '41.33.2.2', ua: 'test-agent' });

// ---------- الأرشفة بعد التوقيع ----------
ok(signed.ok === true, 'UJ-CT-07 · العقد اتوقّع', signed.signature_id);
ok(signed.archive && signed.archive.id > 0, 'UJ-CT-07 · الأرشيف اتعمل مع التوقيع نفسه', signed.archive_warning || 'ok');
ok(!signed.archive_warning, 'UJ-CT-07 · مفيش تحذير أرشفة', signed.archive_warning);
const arow = CA.rowOfSig(signed.signature_id);
ok(!!arow, 'UJ-CT-07 · صف أرشيف مربوط برقم التوقيع');
ok(arow && arow.snapshot_hash === signed.hash, 'UJ-CT-07 · بصمة النسخة في الأرشيف = بصمة التوقيع', arow && arow.snapshot_hash.slice(0, 12));

// ---------- الملف على الديسك بره public ----------
const full = path.join(CA.dir(), arow.file_name);
ok(fs.existsSync(full), 'UJ-CT-07 · ملف الأرشيف موجود على الديسك', arow.file_name);
ok(!path.resolve(full).startsWith(path.join(ROOT, 'public')), 'UJ-CT-07 · الأرشيف مش جوه public (مش بيتقدم كملف ثابت)');
const bytes = fs.readFileSync(full);
ok(crypto.createHash('sha256').update(bytes).digest('hex') === arow.file_sha256, 'UJ-CT-07 · بصمة الملف مطابقة للمسجّل', arow.file_sha256.slice(0, 12));
const payload = JSON.parse(bytes.toString('utf8'));
ok(payload && payload.signature && payload.signature.snapshot_hash === signed.hash, 'UJ-CT-07 · الملف جواه بصمة النسخة الموقّعة');
ok(payload && payload.contract && String(payload.contract.contract_no || '') === 'CTR-AR-0001', 'UJ-CT-07 · الملف جواه نسخة العقد نفسها', payload && payload.contract && payload.contract.contract_no);
ok(payload && payload.signature && payload.signature.signer_name === 'محمد أحمد' && payload.signature.ip === '41.33.2.2', 'UJ-CT-07 · السجل الكامل: الاسم والـIP');
ok(!!(payload && payload.signature && payload.signature.signed_at), 'UJ-CT-07 · وقت التوقيع في الأرشيف');

// ---------- التحقق ----------
const v1 = CA.verify(arow);
ok(v1.verified === true && v1.status === 'archived', 'UJ-CT-07 · التحقق بيمر على ملف سليم', JSON.stringify({ status: v1.status }));
ok(v1.label && v1.label.ar === 'مؤرشف' && v1.label.en === 'Archived', 'UJ-CT-07 · حالة الأرشيف ليها تسمية عربي وإنجليزي', JSON.stringify(v1.label));

// ---------- التكرار مايعملش صف تاني ----------
const again = CA.archiveSignature(signed.signature_id, staff);
ok(again.existed === true && Number(again.id) === Number(arow.id), 'UJ-CT-07 · أرشفة نفس التوقيع تاني = نفس الصف (idempotent)');
ok(CA.listOfContract(cid).length === 1, 'UJ-CT-07 · أرشيف العقد فيه صف واحد بس');

// ---------- التلاعب في الملف بيتكشف ----------
fs.appendFileSync(full, '\n');
const v2 = CA.verify(CA.rowOfId(arow.id));
ok(v2.verified === false && v2.status === 'tampered', 'UJ-CT-07 · أي تغيير في ملف الأرشيف بيتكشف (بصمة مختلفة)', v2.status);
ok(v2.label && v2.label.ar === 'البصمة مختلفة — الملف اتغيّر', 'UJ-CT-07 · رسالة التلاعب بالعربي', v2.label && v2.label.ar);

// ---------- الأرشفة بترفض عقد مش موقّع ----------
const cid2 = newContract('CTR-AR-0002', 18000);
CS.start(cid2, client, { ip: '41.33.2.3' });
const pendRow = D.db.prepare("SELECT id FROM contract_signatures WHERE contract_id=? AND status='pending' ORDER BY id DESC LIMIT 1").get(cid2);
let err = null;
try { CA.archiveSignature(pendRow.id, staff); } catch (e) { err = e; }
ok(err && err.code === 'NOT_SIGNED', 'UJ-CT-07 · مفيش أرشيف لعقد لسه ما اتوقّعش', err && err.code);

// ---------- الأرشيف بيلحق الماضي (backfill) ----------
const code2 = codeFor(cid2);
const signed2 = CS.sign(cid2, { full_name: 'سارة علي', code: code2 }, client, { ip: '41.33.2.3' });
// نمثّل عقد قديم اتوقّع قبل البند: نمسح أرشيفه
const row2 = CA.rowOfSig(signed2.signature_id);
try { fs.rmSync(path.join(CA.dir(), row2.file_name), { force: true }); } catch (e) { }
D.db.prepare('DELETE FROM contract_archive WHERE signature_id=?').run(signed2.signature_id);
ok(CA.rowOfSig(signed2.signature_id) == null, 'UJ-CT-07 · عقد قديم من غير أرشيف قبل الترشيح');
const bf = CA.backfill(staff);
ok(bf.ok === true && bf.archived >= 1, 'UJ-CT-07 · backfill أرشف العقود القديمة', JSON.stringify({ archived: bf.archived }));
const back = CA.rowOfSig(signed2.signature_id);
ok(!!back && CA.verify(back).verified === true, 'UJ-CT-07 · الأرشيف المرشّح بيتحقق منه', back && back.file_sha256.slice(0, 12));

// ---------- الصلاحيات ----------
ok(CA.summary(cid).count === 1, 'UJ-CT-07 · ملخص أرشيف العقد بيرجّع صفوفه', CA.summary(cid).count);
ok(CA.STATUS_LABEL.missing.ar === 'الملف مفقود' && CA.STATUS_LABEL.missing.en === 'File missing', 'UJ-CT-07 · تسميات الحالات كاملة عربي/إنجليزي');
const missing = CA.verify({ id: 999, file_name: 'nope/missing.json', file_sha256: 'x', snapshot_hash: 'y' });
ok(missing.verified === false && missing.status === 'missing', 'UJ-CT-07 · ملف مفقود = حالة «الملف مفقود» مش انهيار');

// ---------- المسار متوصل ----------
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/contractsign'\)\.route\(/.test(SRV), 'UJ-CT-07 · مسار التوقيع والأرشيف متوصل في server.js');
const CSRC = fs.readFileSync(path.join(ROOT, 'contractsign.js'), 'utf8');
ok(/contractarchive'\)\.archiveSignature\(/.test(CSRC), 'UJ-CT-07 · التوقيع بينادي الأرشفة');
ok(/p\[2\] === 'file'/.test(CSRC) && /p\[2\] === 'backfill'/.test(CSRC), 'UJ-CT-07 · تنزيل ملف الأرشيف + ترشيح الماضي على المسار');

console.log('\n' + (fail ? 'فشل' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
