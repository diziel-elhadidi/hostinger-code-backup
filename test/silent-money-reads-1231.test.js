'use strict';
// ============================================================================
// test/silent-money-reads-1231.test.js — SILENT-MONEY-READS (٣١ ديسمبر ٢٠٢٦)
//   الجرد لقى ١٨ موضع في مسارات فلوس بيلعوا فشل قراءة في `catch` فاضي.
//   أخطرهم: عمولة البوليصة · إجمالي المدفوعات على المطالبة · أسعار عروض الموردين ·
//   بيانات الشركة الضريبية — كلها ترجع صفر أو قيمة ناقصة من غير أي أثر.
//   الإصلاح: الفشل بقى بيتسجل (procsafe.note('silent_read_failed') + console.error)
//   والقيمة الاحتياطية زي ما هي — مفيش تغيير في السلوك، بس مفيش سكوت.
//   node test/silent-money-reads-1231.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

// ---------- ١) الـ١٨ موضع مبقاش فيهم catch فاضي ----------
const SITES = [
  'analysis.js', 'backupx.js', 'bol.js', 'claims.js', 'compute.js', 'dbol.js', 'linking.js',
  'paydemand.js', 'paylink.js', 'periodlock.js', 'portal.js', 'public-api.js', 'wipeops.js',
];
// كل سطر فيه قراءة فلوس بقت بتسجل: بنعدّ في كل ملف السطور اللي فيها silent_read_failed
let noted = 0;
for (const f of SITES) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  noted += (src.match(/silent_read_failed/g) || []).length;
}
ok(noted >= 17, '١٧ موضع على الأقل بقى بيسجل فشل القراءة (كانوا صفر)', noted);

// ---------- ٢) مواضع محددة بالاسم: العمولة على البوليصة ----------
const BOL = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8');
ok(/SELECT commission FROM operations WHERE code=\?[\s\S]{0,400}silent_read_failed/.test(BOL), 'عمولة البوليصة: فشل القراءة بيتسجل', '');
const DBOL = fs.readFileSync(path.join(ROOT, 'dbol.js'), 'utf8');
ok(/SELECT commission FROM operations WHERE code=\?[\s\S]{0,400}silent_read_failed/.test(DBOL), 'عمولة نسخة ديزل: فشل القراءة بيتسجل', '');
const PD = fs.readFileSync(path.join(ROOT, 'paydemand.js'), 'utf8');
ok(/SUM\(amount\),0\) s FROM invoice_payments[\s\S]{0,400}silent_read_failed/.test(PD), 'إجمالي المدفوعات على المطالبة: فشل القراءة بيتسجل', '');

// ---------- ٣) سلوك حقيقي: مطالبة + قراءة مدفوعات بترمي ----------
const H = require('./_ujops');
const { D } = H.boot('silentmoney');
const notes = [];
try {
  const pp = require.resolve('../procsafe');
  const real = require('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: Object.assign({}, real, { note: (k, e, x) => { notes.push({ k, x, msg: String((e && e.message) || e) }); } }) };
} catch (e) { console.log('setup procsafe: ' + e.message); }

const PDm = require('../paydemand');
try { PDm.ensure(); } catch (e) { console.log('ensure: ' + e.message); }
const CL = D.insert('parties', { name: 'عميل مطالبة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' }, 'test');
try { D.db.prepare("INSERT INTO invoices(invoice_no, party_code, total, status, issue_date, created_at) VALUES(?,?,?,?,?,?)").run('INV-SM-1', CL, 1000, 'صادرة', '2026-12-01', D.now()); } catch (e) { console.log('invoice: ' + e.message); }
let claim = null;
try { claim = PDm.open({ party: CL, amount: 1000, currency: 'جنيه', due_date: '2026-12-20', note: 'اختبار' }, { username: 'tester' }); } catch (e) { console.log('open: ' + e.message); }

// بنكسر قراءة مجموع المدفوعات
const realPrepare = D.db.prepare.bind(D.db);
D.db.prepare = function (sql) {
  if (/SUM\(amount\),0\) s FROM invoice_payments/.test(String(sql))) throw new Error('disk I/O error (اختبار)');
  return realPrepare(sql);
};
let threw = null, out = null;
try { out = claim ? PDm.view(claim.code || claim) : null; } catch (e) { threw = e; } finally { D.db.prepare = realPrepare; }

ok(threw === null, 'فشل قراءة المدفوعات مبيرميش خطأ على المستخدم', threw && threw.message);
ok(!!out, 'الدالة رجّعت نتيجة برضه (قيمة احتياطية)', JSON.stringify(out).slice(0, 120));
ok(notes.some((n) => n.k === 'silent_read_failed' && /paydemand\.js/.test(String(n.x && n.x.where))), 'الفشل اتسجل باسم paydemand.js', JSON.stringify(notes.map((n) => n.x)).slice(0, 200));
ok(notes.some((n) => /disk I\/O/.test(n.msg)), 'الرسالة الأصلية اتحفظت (مش بلع)', JSON.stringify(notes.map((n) => n.msg)).slice(0, 160));

// ---------- ٤) والحالة السليمة مابتسجلش فشل كاذب ----------
notes.length = 0;
try { if (claim) PDm.view(claim.code || claim); } catch (e) { }
ok(notes.length === 0, 'قراءة سليمة ⇒ مفيش تسجيل فشل كاذب', notes.length);

console.log('\nSILENT-MONEY-READS: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
