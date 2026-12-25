'use strict';
// ============================================================================
// test/ui-098-pct-wiring.test.js — بند UI-098 (الجزء الثاني: الربط)
// كسر في التخزين · نسبة في العرض · تحويل صريح في الإدخال — والمسارات بتقرا من pct.js:
//   الفاتورة المطبوعة · تقرير الضرايب (الحساب + لكل عميل) · رسوم إدارية/نسب في الكود.
//   node test/ui-098-pct-wiring.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const H = require('./_evharness').boot('pctwire');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

const now = D.now();
const ROOT = path.join(__dirname, '..');
const IN = require(path.join(ROOT, 'invoices'));
const TAX = require(path.join(ROOT, 'tax'));

try { D.db.prepare("DELETE FROM settings WHERE k='vat_registered'").run(); } catch (e) {}
D.setSetting('vat_rate', 0.14);
D.setSetting('vat_base_by_service', { trip_lump: 'total' });
D.bump();

H.ins('parties', { code: 'CL-P1', type: 'عميل مباشر', name: 'عميل نسبة', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
H.ins('offers', { code: 'OF-P1', date: '2026-12-01', client: 'CL-P1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
H.ins('operations', { code: 'OP-P1', offer: 'OF-P1', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', truck: 'TR-P1', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0, c_cur: 'جنيه', s_cur: 'جنيه', c_vat: 'نعم' });
let invErr = null;
try { IN.createFromOp({ opCode: 'OP-P1', dueDays: null, user: 'admin', notes: 'pct wiring' }); } catch (e) { invErr = e; }
const row = H.db.prepare("SELECT * FROM invoices WHERE op_code='OP-P1'").get();
ok(!!row, '(١) الفاتورة طلعت', invErr && invErr.message);
ok(row && Math.abs(Number(row.vat_rate) - 0.14) < 1e-9, '(١) التخزين كسر عشري زي ما هو (0.14)', row && row.vat_rate);

const acc = TAX.account('جنيه');
ok(acc && acc.rate === 0.14, '(٢) الحساب بيرجّع الكسر الخام زي ما هو (0.14) للتوافق', acc && acc.rate);
ok(acc && acc.rate_text === '14٪', '(٢) ومعاه نص جاهز للعرض «14٪» من pct.js', acc && acc.rate_text);
const it0 = (acc && acc.items || [])[0];
ok(it0 && it0.rate_text === '14٪', '(٢) وكل حركة ضريبة معاها rate_text', it0 && it0.rate_text);

const bp = TAX.byParty({ cur: 'جنيه' });
const bp0 = (bp.rows || [])[0];
ok(bp0 && bp0.rate_text === '14٪', '(٢) وتقرير الضريبة لكل عميل فيه rate_text «14٪»', bp0 && bp0.rate_text);
ok(bp && bp.totals && bp.totals.rate_text === '14٪', '(٢) والإجمالي كذلك', bp && bp.totals && bp.totals.rate_text);

const scan = (f) => {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const hits = [];
  src.split('\n').forEach((line, i) => {
    if (/^\s*\/\//.test(line)) return;
    if (/LIKE/.test(line)) return;   // أنماط بحث SQL مش نسب
    if (/\+ '٪'|\+ "%"/.test(line)) hits.push({ file: f, line: i + 1, code: line.trim().slice(0, 120) });
  });
  return hits;
};
const adhoc = [].concat(scan('invoices.js'), scan('tax.js'), scan('pricelayer.js'));
ok(adhoc.length === 0, '(٣) مفيش نسبة بتتلزق في الكود بـ«٪» بره pct.js', adhoc);

(async () => {
  const uid = H.user('acc-pct', 'admin');
  const ck = H.sess(uid);
  const pr = await H.call('GET', '/api/invoices/' + encodeURIComponent(row.invoice_no) + '/print', { cookie: ck });
  const html = String((pr && pr.body) || '');
  ok(pr && pr.status === 200, '(٤) الفاتورة بتطبع', pr && pr.status);
  ok(/14٪/.test(html), '(٤) وسطر الضريبة مكتوب عليه «14٪» — نسبة مش 0.14', (html.match(/ضريبة القيمة المضافة[^<]{0,30}/) || [''])[0]);
  ok(!/0\.14/.test(html), '(٤) ومفيش 0.14 مطبوع كأنه نسبة');
  const moneyLatin = (html.match(/[0-9][0-9,]*\.\d{2}/g) || []).length;
  const moneyArabic = (html.match(/[٠-٩][٠-٩٬]*٫[٠-٩]{2}/g) || []).length;
  const pctLatin = (html.match(/[0-9]+(?:\.[0-9]+)?٪/g) || []).length;
  const pctArabic = (html.match(/[٠-٩]+(?:٫[٠-٩]+)?٪/g) || []).length;
  ok(moneyLatin > 0 && pctLatin > 0, '(٤) الفلوس والنسب الاتنين بأرقام لاتينية', { moneyLatin, pctLatin });
  ok(moneyArabic === 0 && pctArabic === 0, '(٤) مفيش أي رقم عربي في الصفحة — نظام أرقام واحد (لاتيني) في الورقة كلها', { moneyArabic, pctArabic });

  console.log('\nUI-098-WIRING: ' + (fails ? 'FAILED: ' + fails : 'ALL PASS'));
  try { H.done(); } catch (e) {}
  process.exit(fails ? 1 : 0);
})();
