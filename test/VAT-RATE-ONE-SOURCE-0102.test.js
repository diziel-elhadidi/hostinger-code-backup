'use strict';
// ============================================================================
// VAT-RATE-ONE-SOURCE-0102 — ٢ يناير ٢٠٢٧
//   الضريبة كانت ٤ مسارات: invoices بيرفض لو مش مسجّلة، وcompute/bol/docsen بيرجعوا ٠٫١٤ بصمت.
//   القاعدة (محمد): صفر نسبة مكتوبة في الكود — كل نسبة من الإعدادات، والناقص رفض بصوت عالي.
//   الترحيل بيزرع ٠٫١٤ مرة واحدة عشان الفواتير اللي كانت بتطلع ١٤٪ تفضل ١٤٪.
// ============================================================================
const H = require('./_evharness').boot('vatone0102');
const D = H.D;
const VR = require('../vatrate');
const INV = require('../invoices');
const DEP = require('../ratedefaults');

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
// setVat(null) = حالة قاعدة قبل الترحيل (مفيش نسبة ومفيش علامة ترحيل). setVat('rate') = نسبة مسجّلة.
const setVat = (v) => { try { if (v === null) D.db.prepare("DELETE FROM settings WHERE k IN ('vat_rate','vat_rate_seeded')").run(); else D.setSetting('vat_rate', v); } catch (e) { console.log('SET-ERR ' + e.message); } try { D.bump(); } catch (e) { } };
// شيل النسبة بس، وعلامة الترحيل تفضل (قاعدة اترحّلت وبعدين النسبة اتشالت)
const unsetRate = () => { try { D.db.prepare("DELETE FROM settings WHERE k='vat_rate'").run(); } catch (e) { } try { D.bump(); } catch (e) { } };

(async () => {
  // ---------- ١) الزرع: مفيش نسبة ⇒ ٠٫١٤ مرة واحدة ----------
  setVat(null);
  const s1 = VR.seed();
  ok(s1.seeded === true && Number(s1.value) === 0.14, '١) الترحيل زرع ٠٫١٤', s1);
  ok(VR.settingsRate() === 0.14, '١ب) النسبة المسجّلة بقت ٠٫١٤', VR.settingsRate());
  const s2 = VR.seed();
  ok(s2.seeded === false, '١ج) الزرع مش بيتكرر لو النسبة موجودة', s2);

  // ---------- ٢) مسجّلة ⇒ كل المسارات نفس الرقم ----------
  const r = VR.rate({});
  ok(r === 0.14, '٢) rate({}) = ٠٫١٤', r);
  ok(VR.rate({ c_vat_rate: 0.05 }) === 0.05, '٢ب) نسبة النقلة ب تكسب', VR.rate({ c_vat_rate: 0.05 }));
  const invRate = (() => { try { const L = INV.linesFor({ code: 'OP-VAT', client_price: 1000, c_vat: 'نعم', c_cur: 'EGP', qty: 1, c_calc: 'نقلة' }); return L && L.subtotal != null ? VR.rate({}) : 'NO'; } catch (e) { return 'ERR:' + e.code; } })();
  ok(invRate === 0.14, '٢ج) مسار الفاتورة بيقرا نفس المصدر (٠٫١٤)', invRate);

  // ---------- ٣) مش مسجّلة ⇒ رفض بصوت عالي (مش ٠٫١٤ بصمت) ----------
  unsetRate();
  ok(VR.settingsRate() === null, '٣) النسبة اتشالت', VR.settingsRate());
  const s3 = VR.seed();
  ok(s3.seeded === false && s3.reason === 'already-migrated', '٣أ) الترحيل مش بيرجع يزرع بعد ما اتشالت', s3);
  let threw = null;
  try { VR.rate({}); } catch (e) { threw = e; }
  ok(!!threw && threw.code === 'VAT_RATE_NOT_SET' && threw.status === 400, '٣ب) rate() بيرفض برسالة وسبب واضح', threw && threw.code);
  // ٣ج) توصيل: الأربع مسارات بتنادي نفس الدالة (مفيش مسار بيحسب لوحده)
  {
    const fs2 = require('node:fs'), p2 = require('node:path');
    const want = ['invoices.js', 'bol.js', 'docsen.js', 'compute.js'];
    const missing = want.filter((f) => !/require\('\.\/vatrate'\)\.rate\(/.test(fs2.readFileSync(p2.join(__dirname, '..', f), 'utf8')));
    ok(missing.length === 0, '٣ج) الأربع مسارات (فاتورة · بوليصة · مستند · حساب) بتنادي vatrate.rate', missing);
  }
  ok(VR.rate({ c_vat_rate: 0.14 }) === 0.14, '٣د) النقلة اللي عليها نسبة مسجّلة لسه بتعدّي', VR.rate({ c_vat_rate: 0.14 }));

  // ---------- ٤) مفيش ٠٫١٤ مكتوب في المسارات التلاتة ----------
  const fs = require('node:fs'); const path = require('node:path');
  for (const f of ['compute.js', 'bol.js', 'docsen.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    // مسموح ذكر ٠٫١٤ في نص رسالة تحذير بس (why:) — مش كقيمة افتراضية للحساب
    const bad = src.split('\n').filter((l) => /DEFAULT_VAT_RATE/.test(l) && !/why:/.test(l));
    ok(bad.length === 0, '٤) ' + f + ' مابيحسبش بـ٠٫١٤ مكتوب', bad.map((l) => l.trim().slice(0, 60)));
  }

  // ---------- ٥) الزرع بيرجّع السلوك القديم بالحرف ----------
  setVat(null);
  VR.seed();
  ok(VR.rate({}) === DEP.DEFAULT_VAT_RATE, '٥) بعد الزرع: نفس النسبة القديمة (٠٫١٤)', VR.rate({}));

  console.log('\nVAT-RATE-ONE-SOURCE-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
  try { H.done && H.done(); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
