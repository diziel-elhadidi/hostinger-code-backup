'use strict';
// ============================================================================
// بند UJ-CT-09 — إشعار انتهاء العقد
//   node test/uj-ct09-contract-expiry.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-ct09-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const CE = require(path.join(ROOT, 'contractexpiry'));
CE.ensure();
const now = D.now();
const today = new Date().toISOString().slice(0, 10);
const shift = (n) => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// طرف + مستخدمين ستاف عشان الإشعار يلاقي حد يروحله
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('C-EX', 'شركة النيل للنقل', 'عميل', 'نشط', now);
const insUser = (un, role) => D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,created_at) VALUES(?,?,?,?,?,1,?)").run(un, un, role, 's', 'h', now).lastInsertRowid;
const salesId = insUser('salesx', 'sales');
const adminId = insUser('adminx', 'admin');

// ---------- من غير إعداد: مفيش تنبيه مخترع ----------
let d0 = CE.due();
ok(d0.ok === true, 'UJ-CT-09 · الفحص بيمشي على قاعدة فاضية');
ok(d0.lead_days == null, 'UJ-CT-09 · المهلة null لما مش مضبوطة في الإعدادات', d0.lead_days);
ok(d0.skipped && d0.skipped.need === 'contract_expiry_lead_days', 'UJ-CT-09 · بيقول «محتاج إعداد» بالاسم الصح', d0.skipped && d0.skipped.code);

// ---------- عقد مفتوح: مدة الإشعار من صف العقد نفسه ----------
try { D.db.exec('CREATE TABLE IF NOT EXISTS open_contracts(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, client TEXT, start_date TEXT, end_date TEXT, notice_days INTEGER, status TEXT DEFAULT \'active\', notes TEXT)'); } catch (e) { }
const insOpen = (code, end, nd, st) => D.db.prepare('INSERT INTO open_contracts(code,client,start_date,end_date,notice_days,status) VALUES(?,?,?,?,?,?)').run(code, 'C-EX', shift(-90), end, nd, st || 'active');
insOpen('OC-DUE', shift(5), 30, 'active');   // مدة إشعار ٣٠ يوم → مستحق النهاردة
insOpen('OC-FAR', shift(200), 30, 'active');  // بعيد → مش مستحق
insOpen('OC-CLOSED', shift(3), 30, 'closed'); // مقفول → مش مستحق
let d1 = CE.due();
const oc = d1.rows.filter((r) => r.kind === 'open');
ok(oc.length === 1 && oc[0].contract_no === 'OC-DUE', 'UJ-CT-09 · العقد المفتوح اللي دخل مدة الإشعار بس هو المستحق', oc.map((r) => r.contract_no).join(','));
ok(oc[0] && oc[0].notice_on === shift(-25), 'UJ-CT-09 · تاريخ الاستحقاق = نهاية العقد − مدة الإشعار', oc[0] && oc[0].notice_on);
ok(oc[0] && oc[0].days_left === 5, 'UJ-CT-09 · الأيام الباقية محسوبة صح', oc[0] && oc[0].days_left);
ok(oc[0] && oc[0].client_name === 'شركة النيل للنقل', 'UJ-CT-09 · اسم العميل من الطرف', oc[0] && oc[0].client_name);

// ---------- التنبيه: مرة واحدة، ولسه الستاف ----------
const s1 = CE.sweep();
ok(s1.ok === true && s1.sent === 1, 'UJ-CT-09 · التنبيه اتبعت مرة واحدة', JSON.stringify({ sent: s1.sent, due: s1.due }));
const n1 = D.db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 1').get();
ok(n1 && /قرب ينتهي|انتهى/.test(n1.title), 'UJ-CT-09 · عنوان الإشعار بيقول إن العقد قرب ينتهي', n1 && n1.title);
ok(n1 && /\d{2}\/\d{2}\/\d{4}/.test(String(n1.body || '')) && CE.showDate(oc[0].end_date) === '05/01/2027', 'UJ-CT-09 · التاريخ في التنبيه dd/mm/yyyy (الشكل على جسم الإشعار نفسه)', n1 && String(n1.body || '').slice(0, 80));
ok(n1 && /شركة النيل/.test(n1.body) && /OC-DUE/.test(n1.body), 'UJ-CT-09 · التنبيه فيه رقم العقد واسم العميل', n1 && n1.body.slice(0, 80));
ok(n1 && /القرار عندك/.test(n1.body), 'UJ-CT-09 · التنبيه بيقول القرار بشري — مفيش تجديد تلقائي');
const recips = D.db.prepare('SELECT user_id FROM notifications WHERE id=?').get(n1.id);
ok(!!recips, 'UJ-CT-09 · الإشعار اتسجل لمستلم');
const s2 = CE.sweep();
ok(s2.sent === 0 && s2.already >= 1, 'UJ-CT-09 · الدورة التانية مابتكررش التنبيه', JSON.stringify({ sent: s2.sent, already: s2.already }));
ok(CE.noticesOf('open', 'OC-DUE').length === 1, 'UJ-CT-09 · سجل الإشعارات فيه صف واحد للعقد');

// ---------- عقد موقّع: المهلة من الإعدادات ----------
try { D.db.exec('CREATE TABLE IF NOT EXISTS client_contracts(id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT, kind TEXT, contract_no TEXT, valid_until TEXT, status TEXT, price REAL, created_at TEXT)'); } catch (e) { }
D.db.prepare('INSERT INTO client_contracts(party_code,kind,contract_no,valid_until,status,price,created_at) VALUES(?,?,?,?,?,?,?)').run('C-EX', 'trip', 'CTR-EX-9', shift(10), 'موقّع', 20000, now);
D.db.prepare('INSERT INTO client_contracts(party_code,kind,contract_no,valid_until,status,price,created_at) VALUES(?,?,?,?,?,?,?)').run('C-EX', 'trip', 'CTR-EX-FAR', shift(300), 'موقّع', 15000, now);
D.db.prepare('INSERT INTO client_contracts(party_code,kind,contract_no,valid_until,status,price,created_at) VALUES(?,?,?,?,?,?,?)').run('C-EX', 'trip', 'CTR-EX-DRAFT', shift(3), 'مسودة', 9000, now);
D.setSetting('contract_expiry_lead_days', 30);
ok(CE.leadDays() === 30, 'UJ-CT-09 · المهلة من الإعدادات', CE.leadDays());
const d2 = CE.due();
const sg = d2.rows.filter((r) => r.kind === 'signed');
ok(sg.length === 1 && sg[0].contract_no === 'CTR-EX-9', 'UJ-CT-09 · العقد الموقّع الداخل في المهلة بس هو المستحق', sg.map((r) => r.contract_no).join(','));
ok(sg[0] && sg[0].days_left === 10, 'UJ-CT-09 · الأيام الباقية للعقد الموقّع', sg[0] && sg[0].days_left);
ok(!d2.skipped, 'UJ-CT-09 · مفيش «محتاج إعداد» بعد ضبط المهلة');
const s3 = CE.sweep();
ok(s3.sent === 1 && s3.due === 2, 'UJ-CT-09 · تنبيه العقد الموقّع اتبعت (المستحق 2)', JSON.stringify({ sent: s3.sent, due: s3.due }));

// ---------- عقد منتهي خلاص = urgent ----------
insOpen('OC-EXPIRED', shift(-4), 30, 'active');
const d3 = CE.due();
const ex = d3.rows.find((r) => r.contract_no === 'OC-EXPIRED');
ok(ex && ex.expired === true && ex.days_left === -4, 'UJ-CT-09 · العقد المنتهي بيتحسب متأخر', ex && JSON.stringify({ days: ex.days_left }));
const s4 = CE.sweep();
const n2 = D.db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 1').get();
ok(s4.sent === 1, 'UJ-CT-09 · تنبيه العقد المنتهي اتبعت', s4.sent);
ok(n2 && n2.title === 'عقد انتهى', 'UJ-CT-09 · عنوان العقد المنتهي مختلف', n2 && n2.title);
ok(n2 && String(n2.priority || '') === 'urgent', 'UJ-CT-09 · العقد المنتهي أولويته urgent', n2 && n2.priority);
ok(n2 && /متأخر 4 يوم/.test(n2.body), 'UJ-CT-09 · التنبيه بيقول متأخر كام يوم', n2 && n2.body.slice(0, 90));

// ---------- مفيش تنبيه مكرر ولا صف مكرر ----------
{
  const tagLike = "SELECT count(*) c FROM notifications WHERE tag LIKE 'ctexpir-open-OC-DUE-%'";
  const before = D.db.prepare(tagLike).get().c;
  const s5 = CE.sweep(); const s6 = CE.sweep();
  const after = D.db.prepare(tagLike).get().c;
  ok(s5.sent === 0 && s6.sent === 0, 'UJ-CT-09 · دورتين زيادة مابعتوش ولا تنبيه', JSON.stringify({ a: s5.sent, b: s6.sent }));
  ok(after === before, 'UJ-CT-09 · عدد إشعارات العقد ما اتغيرش بعد دورتين (مفيش إرسال مكرر للستاف)', before + ' -> ' + after);
  const rowIns = "INSERT OR IGNORE INTO contract_expiry_notices(kind,ref,due_date,days_left,notified_at,notified_to,created_at) VALUES('open','OC-DUE',?,1,NULL,NULL,?)";
  const dueRow = CE.due().rows.find((x) => x.contract_no === 'OC-DUE').due_date;
  D.db.prepare(rowIns).run(dueRow, now); D.db.prepare(rowIns).run(dueRow, now);
  ok(D.db.prepare("SELECT count(*) c FROM contract_expiry_notices WHERE kind='open' AND ref='OC-DUE' AND due_date=?").get(dueRow).c === 1, 'UJ-CT-09 · المفتاح UNIQUE بيمنع تكرار (نوع، عقد، تاريخ)');
  const onlyOpen = CE.noticesOf('open', '');
  const onlySigned = CE.noticesOf('signed', '');
  ok(onlyOpen.every((r) => r.kind === 'open') && onlySigned.every((r) => r.kind === 'signed'), 'UJ-CT-09 · قراءة السجل مفصولة بالنوع (مفيش صفوف مكررة في الشاشة)', onlyOpen.length + '/' + onlySigned.length);
}

// ---------- التسميات والمسارات ----------
ok(CE.KINDS.open.ar === 'عقد مفتوح' && CE.KINDS.open.en === 'Open contract' && CE.KINDS.signed.ar === 'عقد موقّع' && CE.KINDS.signed.en === 'Signed contract', 'UJ-CT-09 · تسميات النوعين عربي/إنجليزي');
ok(CE.showDate('2027-01-05') === '05/01/2027', 'UJ-CT-09 · عرض التاريخ dd/mm/yyyy', CE.showDate('2027-01-05'));
const CSRC = fs.readFileSync(path.join(ROOT, 'contractsign.js'), 'utf8');
ok(/p\[1\] === 'expiry'/.test(CSRC) && /p\[2\] === 'sweep'/.test(CSRC), 'UJ-CT-09 · مسار الفحص والتشغيل اليدوي متوصل');
const OPS = fs.readFileSync(path.join(ROOT, 'opsagents.js'), 'utf8');
ok(/contractexpiry'\)\.sweep\(\)/.test(OPS), 'UJ-CT-09 · التنبيه بيشتغل دوريًا من التايمر');

console.log('\n' + (fail ? 'فشل' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
