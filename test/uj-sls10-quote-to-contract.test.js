'use strict';
// ============================================================================
// بند UJ-SLS-10 — عرض السعر كعقد
//   node test/uj-sls10-quote-to-contract.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-sls10-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
// جداول الاختبار بالشكل اللي الشجرة بتستخدمه
try { D.db.exec(`CREATE TABLE IF NOT EXISTS client_contracts(id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, kind TEXT NOT NULL, trucks_count INTEGER, truck_type TEXT, duration TEXT, from_place TEXT, to_place TEXT, cargo TEXT, quantities TEXT, company TEXT, notes TEXT, status TEXT NOT NULL, price REAL, price_cur TEXT, price_note TEXT, price_by TEXT, price_at TEXT, created_at TEXT NOT NULL)`); } catch (e) { }
try { D.db.exec("CREATE TABLE IF NOT EXISTS price_log(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, party TEXT, party_name TEXT, ref TEXT, by TEXT, kind TEXT, final REAL, basis TEXT, cargo TEXT, truck TEXT)"); } catch (e) { }
const SQ = require(path.join(ROOT, 'salesquotes'));
SQ.init();
const now = D.now();
const today = new Date().toISOString().slice(0, 10);

D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('C-SLS', 'شركة النيل للنقل', 'عميل', 'نشط', now);
const sales = { id: 11, username: 'sales10', role: 'sales', name: 'مبيعات' };
const portal = { id: 12, username: 'client10', role: 'portal', party: 'C-SLS' };

const ctx = () => {
  const box = { sent: null };
  return {
    box, res: {},
    send: (res, code, obj) => { box.sent = obj; return obj; },
    bad: (m) => { const e = new Error(m); e.code = 'BAD'; throw e; },
    forbid: (m) => { const e = new Error(m); e.code = 'FORBID'; throw e; },
    nf: (m) => { const e = new Error(m); e.code = 'NF'; throw e; },
  };
};
const insQuote = (code, st, extra) => {
  const q = Object.assign({
    code, no: 'SNT-2026-0' + code.slice(-1), brand: 'SNT', status: st, client: 'C-SLS', client_name: 'شركة النيل للنقل',
    date: today, validity: 15, terms: JSON.stringify(['طريقة وموعد السداد حسب الاتفاق']), lines: JSON.stringify([
      { from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP', price: 12000, note: 'خط رئيسي' },
      { from: 'القاهرة', to: 'أسوان', truck: 'تريلا', currency: 'EGP', price: 26000 }]),
    info: JSON.stringify({ basis: 'للنقلة', cargo: 'حديد', tons: 30 }), created_at: now, created_by: 'sales10', updated_at: now,
  }, extra || {});
  D.db.prepare(`INSERT INTO sales_quotes(code,no,brand,status,client,client_name,date,validity,terms,lines,info,created_at,created_by,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(q.code, q.no, q.brand, q.status, q.client, q.client_name, q.date, q.validity, q.terms, q.lines, q.info, q.created_at, q.created_by, q.updated_at);
  return D.db.prepare('SELECT * FROM sales_quotes WHERE code=?').get(code);
};

// ---------- العرض المقبول يتحوّل لعقد ----------
const row = insQuote('SQ10A', SQ.ST.won);
const c1 = ctx();
SQ.toContracts(c1, sales, row, {});
const made = (c1.box.sent && c1.box.sent.contracts) || [];
ok(c1.box.sent && c1.box.sent.ok === true, 'UJ-SLS-10 · التحويل رجّع ok');
ok(made.length === 2, 'UJ-SLS-10 · عقد لكل سطر في العرض', made.length);
const dbContracts = D.db.prepare("SELECT * FROM client_contracts WHERE party_code='C-SLS' ORDER BY id").all();
ok(dbContracts.length === 2, 'UJ-SLS-10 · العقدين اتسجلوا في عقود العملاء', dbContracts.length);
ok(dbContracts[0] && dbContracts[0].status === 'بانتظار العميل', 'UJ-SLS-10 · العقد بيدخل «بانتظار العميل» مش مسودة ضايعة', dbContracts[0] && dbContracts[0].status);
ok(dbContracts[0] && +dbContracts[0].price === 12000 && +dbContracts[1].price === 26000, 'UJ-SLS-10 · السعر من سطور العرض نفسه (مفيش سعر محسوب من جديد)', dbContracts.map((c) => c.price).join(','));
ok(dbContracts[0] && dbContracts[0].price_basis === 'trip' && dbContracts[0].price_cur === 'EGP', 'UJ-SLS-10 · الأساس والعملة من العرض', dbContracts[0] && (dbContracts[0].price_basis + '/' + dbContracts[0].price_cur));
ok(/^CTR-\d{4}-\d{4}$/.test(String(dbContracts[0].contract_no || '')), 'UJ-SLS-10 · رقم العقد متسلسل بصيغة CTR-YYYY-NNNN', dbContracts[0] && dbContracts[0].contract_no);
ok(dbContracts[0] && dbContracts[0].from_place === 'القاهرة' && dbContracts[0].to_place === 'الإسكندرية', 'UJ-SLS-10 · خط السير جوه العقد', dbContracts[0] && (dbContracts[0].from_place + ' ← ' + dbContracts[0].to_place));
ok(dbContracts[0] && /من عرض السعر SNT-2026-0A/.test(String(dbContracts[0].notes)), 'UJ-SLS-10 · العقد بيقول إنه من عرض سعر (تتبّع)', dbContracts[0] && dbContracts[0].notes);
ok(dbContracts[0] && /السداد/.test(String(dbContracts[0].ops_terms)), 'UJ-SLS-10 · شروط العرض انتقلت للعقد', dbContracts[0] && String(dbContracts[0].ops_terms).slice(0, 30));
const vu = dbContracts[0] && dbContracts[0].valid_until;
const expectVu = (() => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 15); return d.toISOString().slice(0, 10); })();
ok(vu === expectVu, 'UJ-SLS-10 · الصلاحية = تاريخ العرض + مدة الصلاحية', vu + ' vs ' + expectVu);
const qAfter = D.db.prepare('SELECT * FROM sales_quotes WHERE code=?').get('SQ10A');
const rec = (() => { try { return JSON.parse(qAfter.contracts || '[]'); } catch (e) { return []; } })();
ok(rec.length === 2, 'UJ-SLS-10 · العرض بيسجّل أرقام العقود اللي اتفتحت منه', rec.map((x) => x.contract_no).join(','));

// ---------- التحويل مرة واحدة ----------
const c2 = ctx(); let err = null;
try { SQ.toContracts(c2, sales, D.db.prepare('SELECT * FROM sales_quotes WHERE code=?').get('SQ10A'), {}); } catch (e) { err = e; }
ok(err && /اتحوّل لعقد قبل كده/.test(err.message), 'UJ-SLS-10 · مفيش تحويل تاني لنفس العرض', err && err.message.slice(0, 40));
ok(D.db.prepare("SELECT count(*) c FROM client_contracts WHERE party_code='C-SLS'").get().c === 2, 'UJ-SLS-10 · مفيش عقود مكررة بعد المحاولة التانية');

// ---------- الرفض: مش مقبول / عميل محتمل / بدون سعر ----------
const c3 = ctx(); err = null;
try { SQ.toContracts(c3, sales, insQuote('SQ10B', SQ.ST.sent), {}); } catch (e) { err = e; }
// MSA-0101 (١ يناير ٢٠٢٧): «المقبول بس» بقت «للعرض المقبول فقط» في تحويل الفصحى — نفس الرفض، نص أوضح.
ok(err && /للعرض المقبول فقط/.test(err.message), 'UJ-SLS-10 · عرض مرسل (مش مقبول) ميتحولش', err && err.message.slice(0, 30));

const c4 = ctx(); err = null;
try { SQ.toContracts(c4, sales, insQuote('SQ10C', SQ.ST.won, { client: null }), {}); } catch (e) { err = e; }
ok(err && /عميل محتمل/.test(err.message), 'UJ-SLS-10 · عرض على عميل محتمل ميتحولش لعقد', err && err.message.slice(0, 40));

const c5 = ctx(); err = null;
try { SQ.toContracts(c5, sales, insQuote('SQ10D', SQ.ST.won, { lines: JSON.stringify([{ from: 'القاهرة', to: 'أسوان', price: 0 }]) }), {}); } catch (e) { err = e; }
ok(err && /مفيش سطر فيه سعر/.test(err.message), 'UJ-SLS-10 · مفيش عقد من غير سعر', err && err.message.slice(0, 30));

// ---------- الصلاحيات ----------
const c6 = ctx(); err = null;
try { SQ.toContracts(c6, portal, insQuote('SQ10E', SQ.ST.won), {}); } catch (e) { err = e; }
ok(err && err.code === 'FORBID', 'UJ-SLS-10 · حساب العميل ميعملش عقد لنفسه من العرض', err && err.code);

// ---------- الأرشفة بتمنع ----------
const c7 = ctx(); err = null;
const arch = insQuote('SQ10F', SQ.ST.won);
D.db.prepare('UPDATE sales_quotes SET archived_at=? WHERE code=?').run(now, 'SQ10F');
try { SQ.toContracts(c7, sales, D.db.prepare('SELECT * FROM sales_quotes WHERE code=?').get('SQ10F'), {}); } catch (e) { err = e; }
ok(err && /الأول/.test(err.message), 'UJ-SLS-10 · العرض المؤرشف لازم يترجع الأول', err && err.message.slice(0, 30));

// ---------- التدقيق + المسار ----------
const aud = D.db.prepare("SELECT * FROM audit WHERE action='quote_to_contract' ORDER BY id DESC LIMIT 1").get();
ok(!!aud && String(aud.code) === 'SQ10A', 'UJ-SLS-10 · التحويل متسجل في التدقيق', aud && aud.code);
const SRC = fs.readFileSync(path.join(ROOT, 'salesquotes.js'), 'utf8');
ok(/act === 'contract'/.test(SRC), 'UJ-SLS-10 · مسار التحويل لعقد متوصل في الراوتر');
const row2 = D.db.prepare('SELECT * FROM sales_quotes WHERE code=?').get('SQ10B');
ok(!!row2, 'UJ-SLS-10 · (تحقق) العرض المرفوض لسه زي ما هو');

console.log('\n' + (fail ? 'فشل' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
