'use strict';
// ============================================================================
// بند UJ-CT-03 — توقيع العميل على العقد
//   node test/uj-ct03-contract-sign.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-ct03-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
// الجدول في برود بيتعمل من portal.js — هنا بنعمله بالشكل اللي العقد بيستخدمه
try { D.db.exec(`CREATE TABLE IF NOT EXISTS client_contracts(id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT, kind TEXT, from_place TEXT, to_place TEXT, status TEXT, price REAL, price_cur TEXT, price_basis TEXT, total_price REAL, contract_no TEXT, valid_until TEXT, price_at TEXT, price_note TEXT, ops_terms TEXT, ins_type TEXT, cargo_value REAL, ins_rate REAL, ins_premium REAL, price_by TEXT, created_at TEXT)`); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
const CS = require(path.join(ROOT, 'contractsign'));
CS.ensure();
const now = D.now();

D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('C-CT', 'عميل عقد', 'عميل', 'نشط', now);
const uClient = D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,party,created_at) VALUES(?,?,?,?,?,1,?,?)").run('cct', 'العميل', 'portal', 's', 'h', 'C-CT', now);
const client = { id: uClient.lastInsertRowid, username: 'cct', role: 'portal', party: 'C-CT' };
const staff = { id: 99, username: 'sales1', role: 'sales' };

// عقد مسعّر جاهز لتوقيع العميل
// 2026-12-23 (أمر-٢٥١): العمود kind إجباري (NOT NULL) على برود وفي السكيما — التيست كان بينساه.
const ins = D.db.prepare(`INSERT INTO client_contracts(party_code,kind,from_place,to_place,status,price,price_cur,price_basis,total_price,contract_no,valid_until,price_at,created_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('C-CT', 'open', 'القاهرة', 'أسوان', 'بانتظار العميل', 20000, 'EGP', 'trip', 20000, 'CTR-2026-0001', '2027-01-31', now, now);
const cid = ins.lastInsertRowid;

// ---------- من غير إعداد: مفيش توقيع ----------
let err = null;
try { CS.start(cid, client, {}); } catch (e) { err = e; }
ok(err && err.code === 'NEED_SETTING', 'UJ-CT-03 · من غير مدة صلاحية في الإعدادات مفيش بدء توقيع (مفيش رقم في الكود)', err && err.code);
ok(CS.ttlMin() == null, 'UJ-CT-03 · المهلة بترجع null لما مش مضبوطة');

// ---------- بالإعداد ----------
D.setSetting('contract_sign', { code_ttl_min: 10 });
ok(CS.ttlMin() === 10, 'UJ-CT-03 · المهلة من الإعدادات', CS.ttlMin());
const st = CS.start(cid, client, { ip: '41.33.1.1' });
ok(st.ok === true && st.signature_id > 0, 'UJ-CT-03 · بدء التوقيع بيعمل طلب بكود', JSON.stringify({ id: st.signature_id, ttl: st.ttl_min }));
ok(st.hash && st.hash.length === 64, 'UJ-CT-03 · بصمة النسخة الثابتة اتخزنت (SHA-256)', st.hash && st.hash.slice(0, 12));
ok(st.users === 1, 'UJ-CT-03 · الكود اتبعت لحساب العميل نفسه', st.users);
const note = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(client.id);
ok(note && /كود توقيع العقد/.test(note.title), 'UJ-CT-03 · الإشعار فيه كود التوقيع', note && note.title);
const codeInNote = (String(note.body).match(/(\d{6})/) || [])[1];
ok(!!codeInNote, 'UJ-CT-03 · الكود ٦ أرقام في نص الإشعار', codeInNote && 'ok');

// ---------- الكود الغلط ----------
err = null;
try { CS.sign(cid, { full_name: 'محمد أحمد', code: '000000' }, client, {}); } catch (e) { err = e; }
ok(err && err.code === 'CODE_WRONG', 'UJ-CT-03 · الكود الغلط مرفوض', err && err.code);

// ---------- العقد اتغيّر بعد إرسال الكود ----------
D.db.prepare('UPDATE client_contracts SET price=25000, total_price=25000 WHERE id=?').run(cid);
err = null;
try { CS.sign(cid, { full_name: 'محمد أحمد', code: codeInNote }, client, {}); } catch (e) { err = e; }
ok(err && err.code === 'CONTRACT_CHANGED', 'UJ-CT-03 · لو العقد اتغيّر بعد الكود، التوقيع يترفض (النسخة الثابتة هي المرجع)', err && err.code);

// ---------- نسخة جديدة بعد الرجوع للسعر الأصلي ----------
D.db.prepare('UPDATE client_contracts SET price=20000, total_price=20000 WHERE id=?').run(cid);
const st2 = CS.start(cid, client, {});
ok(st2.ok && st2.signature_id !== st.signature_id, 'UJ-CT-03 · طلب جديد بنسخة جديدة', st2.signature_id);
const note2 = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(client.id);
const code2 = (String(note2.body).match(/(\d{6})/) || [])[1];

// ---------- التوقيع الصح ----------
err = null;
try { CS.sign(cid, { full_name: 'مح', code: code2 }, client, {}); } catch (e) { err = e; }
ok(err && /اسمك الكامل/.test(err.message), 'UJ-CT-03 · الاسم القصير مرفوض', err && err.message);
const signed = CS.sign(cid, { full_name: 'محمد أحمد علي', code: code2 }, client, { ip: '41.33.1.1', ua: 'test-agent' });
ok(signed.ok === true && signed.signed_at, 'UJ-CT-03 · التوقيع اتم', JSON.stringify({ id: signed.signature_id, at: signed.signed_at }));
const row = D.db.prepare('SELECT status, signed_at, signed_by, signature_id, signed_hash FROM client_contracts WHERE id=?').get(cid);
ok(row.status === CS.SIGNED_STATUS && row.signed_at && row.signature_id === signed.signature_id, 'UJ-CT-03 · العقد بقى «موقّع» ومربوط بالتوقيع', JSON.stringify({ st: row.status, sig: row.signature_id }));
ok(row.signed_hash === signed.hash, 'UJ-CT-03 · بصمة العقد الموقّع محفوظة على العقد نفسه');
const rec = CS.record(signed.signature_id);
ok(rec && rec.signer_name === 'محمد أحمد علي' && rec.ip === '41.33.1.1' && rec.ua === 'test-agent', 'UJ-CT-03 · السجل فيه الاسم والوقت والـIP والجهاز', JSON.stringify({ n: rec && rec.signer_name, ip: rec && rec.ip }));
ok(rec && rec.snapshot && rec.snapshot.contract_no === 'CTR-2026-0001', 'UJ-CT-03 · النسخة الثابتة محفوظة جوه السجل');

// ---------- القفل بعد التوقيع ----------
err = null;
try { CS.assertEditable(cid); } catch (e) { err = e; }
ok(err && err.code === 'SIGNED_LOCKED', 'UJ-CT-03 · العقد الموقّع مقفول ضد التعديل', err && err.code);
ok(CS.isSigned(cid) === true, 'UJ-CT-03 · isSigned بترجع صح');

// ---------- التصدير ----------
const ex = CS.exportLog({});
ok(ex && ex.count >= 1 && /snapshot_hash/.test(ex.csv.split('\n')[0]), 'UJ-CT-03 · تصدير السجل للمحامي شغال (CSV برؤوس)', ex && ex.count);
ok((ex.rows || []).some((r) => r.status === 'signed' && r.snapshot_hash === signed.hash), 'UJ-CT-03 · التصدير فيه التوقيع ببصمته');

// ---------- مفيش توقيع من غير كود ----------
const cid2 = D.db.prepare(`INSERT INTO client_contracts(party_code,kind,from_place,to_place,status,price,price_cur,price_basis,total_price,contract_no,created_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run('C-CT', 'open', 'القاهرة', 'الأقصر', 'بانتظار العميل', 9000, 'EGP', 'trip', 9000, 'CTR-2026-0002', now).lastInsertRowid;
err = null;
try { CS.sign(cid2, { full_name: 'محمد أحمد علي', code: '1234' }, client, {}); } catch (e) { err = e; }
ok(err && err.code === 'NO_PENDING', 'UJ-CT-03 · مفيش توقيع من غير كود (لازم طلب بكود الأول)', err && err.code);
// مستخدم مش صاحب العقد
err = null;
try { CS.start(cid2, { id: 5, username: 'other', role: 'portal', party: 'C-OTHER' }, {}); } catch (e) { err = e; }
ok(err && err.status === 403, 'UJ-CT-03 · حساب تاني ما يقدرش يبدأ توقيع على عقد مش بتاعه', err && err.status);

// ---------- الربط ----------
const cc = fs.readFileSync(path.join(ROOT, 'ccontract.js'), 'utf8');
ok(/contractsign'\)\.assertEditable/.test(cc), 'UJ-CT-03 · بوابة الإعادة تسعير موصولة في ccontract.js');
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/require\('\.\/contractsign'\)\.route/.test(srv), 'UJ-CT-03 · مسار التوقيع متوصل في server.js');

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
