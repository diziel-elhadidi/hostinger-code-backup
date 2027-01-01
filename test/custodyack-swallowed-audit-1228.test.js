'use strict';
// ============================================================================
// CUSTODYACK-SWALLOWED-AUDIT-1228 — تدقيق مسارات العهدة كان بيتبلع في catch فاضي.
//   مصدر القرار: main ١١:٥٢م ٢٨ ديسمبر («كمّل على CUSTODYACK-SWALLOWED-AUDIT —
//   وقياسك على custodyflow.js (٤ catch فاضية على أسطر تدقيق) هو الاتجاه الصح»).
//   اللي اتصلح (٣ مواقع): `custody_setting_invalid` (AL.log + D.audit) و`custody_record_auto`.
//   المتروك عن قصد: `custody_paper_request` (سطر ٢٥٦) — معلَّم في الكود إنه مش إقرار،
//   فمش شرط لتسجيل الطلب. الفحص هنا بيحرس إنه يفضل كده.
//   سلوك الاختبار: بنكسر `D.audit` (يرمي) ونتأكد إن الحركة بتتكتب في auditfail بدل ما تختفي،
//   وإن العملية نفسها بتكمّل (مش إقرار، فمش fail-closed).
//   node test/custodyack-swallowed-audit-1228.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const H = require('./_evharness').boot('custswallow');
const _ok0 = H.ok.bind(H);
const ok = (c, l, x) => _ok0(c, 'CUSTODYACK-SWALLOWED-AUDIT: ' + l, x);
const D = H.D;
const CF = require('../custodyflow');
const AF = require('../auditfail');

const afTxt = () => { try { return fs.readFileSync(AF.file(), 'utf8'); } catch (e) { return ''; } };
const src = fs.readFileSync(path.join(__dirname, '..', 'custodyflow.js'), 'utf8');

// ── ١) custody_record_auto: التدقيق بيرمي ⇒ الحركة في auditfail والسجل بيتعمل ──
H.ins('operations', { code: 'OP-CFA-1', status: 'جاري التنفيذ', has_custody: 'نعم' });
const realAudit = D.audit;
D.audit = function () { throw new Error('audit down (محقون)'); };
let made = null, err = null;
try { made = CF.ensureRecord('OP-CFA-1', { username: 'u-cfa' }); } catch (e) { err = e; }
D.audit = realAudit;
ok(err === null, '١) فشل التدقيق مابيكسرش إنشاء سجل العهدة', err && err.message);
ok(!!made, '٢) سجل العهدة التلقائي اتعمل رغم فشل التدقيق', made);
ok(/custody_record_auto/.test(afTxt()), '٣) فشل تدقيق custody_record_auto اتحفظ في auditfail', afTxt().slice(-160));
ok(/audit down \(محقون\)/.test(afTxt()), '٤) السبب الأصلي محفوظ مع الحركة', null);

// ── ٢) custody_setting_invalid: إعداد غلط ⇒ الحركة في auditfail ───────────────
const before = afTxt().length;
D.getSettings = function () { return { custody_client_ack_mode: 'قيمة-مش-موجودة' }; };
D.audit = function () { throw new Error('audit down (محقون)'); };
let cfgOut = null, cfgErr = null;
try { cfgOut = CF.cfg(); } catch (e) { cfgErr = e; }
D.audit = realAudit;
ok(cfgErr === null, '٥) قراءة الإعدادات مابتقعش لو التدقيق وقع', cfgErr && cfgErr.message);
ok(cfgOut && Array.isArray(cfgOut.invalid) && cfgOut.invalid.length === 1, '٦) الإعداد الغلط اتسجل في invalid', cfgOut && cfgOut.invalid);
const after = afTxt();
ok(/custody_setting_invalid/.test(after.slice(before)), '٧) فشل تدقيق custody_setting_invalid اتحفظ في auditfail', after.slice(before).slice(0, 200));

// ── ٣) الحارس على المصدر: مفيش catch فاضي على أسطر التدقيق التلاتة ────────────
ok(!/D\.audit\('system', 'custody_setting_invalid'[^\n]*\} catch \(e\) \{\}/.test(src), '٨) custody_setting_invalid: مفيش catch فاضي');
ok(!/D\.audit\(by, 'custody_record_auto'[^\n]*\} catch \(e\) \{\}/.test(src), '٩) custody_record_auto: مفيش catch فاضي');
ok(/custody_setting_invalid:log/.test(src), '١٠) AL.log بتاعة الإعداد برضه بتروح auditfail');

// ── ٤) الاستثناء المتعمّد بيفضل استثناء (قرار مكتوب في الكود، مش نسيان) ───────
ok(/custody_paper_request[^\n]*catch \(e\) \{ \/\* التدقيق هنا مش شرط لتسجيل الطلب — مش إقرار \*\/ \}/.test(src),
  '١١) custody_paper_request سايب على استثنائه المكتوب (مش إقرار) — محدش «صلّحه» بالغلط');

H.done();
