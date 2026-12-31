'use strict';
// ============================================================================
// test/uj-collect-unavailable.test.js — فشل قراءة الفواتير ٤٠٩ مش ٥٠٠
//
// قرار main ٢٢ ديسمبر ٢٠٢٦: `uj-shipment-source` كان بيرجّع ٥٠٠ على إنشاء طلب شحنة،
// لأن collect.js كان بيرمي Error خام لما قراءة invoices/invoice_payments تفشل.
// القصد كان صح (مش هرجّع قايمة فاضية تبان «مفيش ديون») — التنفيذ كان غلط:
// فشل القراءة حالة عمل معروفة، مش خطأ سيرفر.
// بعد: ٤٠٩ + كود COLLECT_UNAVAILABLE + رسالة عربية. و٤٠٩ مش ٥٠٣ لأن معالج الأخطاء
// في server.js:4912 بيحوّل ٤xx بس؛ أي 5xx بيطلع ٥٠٠ عام تاني.
//   node test/uj-collect-unavailable.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let D = null, C = null;
try { D = require('../db'); } catch (e) { }
try { C = require('../collect'); } catch (e) { }
ok(!!D, 'db بيتحمّل');
ok(!!C, 'collect بيتحمّل');
if (!D || !C) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

// ---------- ١) قراءة ناجحة → مفيش خطأ ----------
let okRes = null, okErr = null;
try { okRes = C.status('C-NOBODY'); } catch (e) { okErr = e; }
ok(okErr === null, 'قراءة الفواتير ناجحة → مفيش خطأ (المسار بيكمّل)', okErr && String(okErr.message).slice(0, 80));
ok(okRes && typeof okRes === 'object', 'وبيرجّع نتيجة');

// ---------- ٢) قراءة فاشلة → ٤٠٩ معرّف ----------
const orig = D.db.prepare.bind(D.db);
D.db.prepare = (sql) => { if (String(sql).indexOf('FROM invoices') >= 0) throw new Error('simulated read failure'); return orig(sql); };
let badErr = null;
try { C.status('C-NOBODY'); } catch (e) { badErr = e; }
D.db.prepare = orig;

ok(!!badErr, 'قراءة فاشلة → بيرمي (مش بيرجّع أرقام ناقصة)');
ok(!!badErr && badErr.status === 409, 'الحالة ٤٠٩ — مش ٥٠٠', badErr && badErr.status);
ok(!!badErr && badErr.status !== 500, 'مش ٥٠٠ (ده اللي كان بيوقف إنشاء الطلب)');
ok(!!badErr && badErr.code === 'COLLECT_UNAVAILABLE', 'الكود COLLECT_UNAVAILABLE');
ok(!!badErr && /جرّب تاني/.test(String(badErr.message)), 'الرسالة عربية ومفهومة للموظف', badErr && String(badErr.message));
ok(!!badErr && String(badErr.where).length > 0, 'الخطأ بيقول مكان القراءة', badErr && badErr.where);

// ---------- ٣) معالج الأخطاء في السيرفر بيحترم ٤٠٩ ----------
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/err\.status >= 400 && err\.status < 500/.test(SRV), 'server.js بيحوّل 4xx لردها الحقيقي — فـ٤٠٩ هيوصل للعميل');

// ---------- ٤) مفيش Error خام فاضل ----------
const SRC = fs.readFileSync(path.join(ROOT, 'collect.js'), 'utf8');
ok(SRC.indexOf("throw new Error('collect:") < 0, 'مفيش throw new Error خام فاضل في collect.js');
// التوقع القديم: 4 مواقع بالشكل «throw unavailable(...)».
// السلوك الصح دلوقتي: كل موقع بياخد النتيجة الاول (ممكن تكون null = تخطي) وبعدين يرمي،
// فالشكل بقى «const _uN = unavailable(...); if (_uN) throw _uN;» — بسبب كوميت 0713dcb
// (تخطي «no such table»). فالعدّ بقى على النداء نفسه (4) مش على throw.
// ٣١ ديسمبر ٢٠٢٦ (COLLECT-UNAVAILABLE): العدّ ٤ بقى قديم — الكوميتات اللي بعد 0713dcb ضافت ٣ مواقع
//   محروسة بنفس النمط: opCollected.ledger (١١٩) · ops.invoices (١٨٩) · status.installments (٢٥٢).
//   المهم مش الرقم: إن **كل** نداء متبوع بحارس بيرمي. بنعدّ النداءات ونتأكد إن كل واحد ليه `if (_uN) throw _uN`.
const _sites = (SRC.match(/unavailable\('[^']*'/g) || []);
const _guarded = (SRC.match(/if \(_u[a-zA-Z0-9]*\) throw _u[a-zA-Z0-9]*/g) || []);
ok(_sites.length >= 4, 'كل مواقع unavailable() معدودة (٧ حاليًا)', _sites.length);
ok(_guarded.length === _sites.length, 'وكل موقع متبوع بحارس بيرمي — مفيش نداء بيتبلع', _guarded.length + '/' + _sites.length);
// ٣١ ديسمبر ٢٠٢٦: الفحص القديم كان بيثبّت الرقم ٤ وبيعدّ `_u\d` بس (المواقع الجديدة بتستخدم `_uo`/`_ui`).
// الحارس الفعلي بقى فوق: كل نداء متبوع بـ if (_uN) throw _uN — العدد النوعي مش المهم.


// ---------- 5) جدول مش موجود = مفيش ديون -> يكمل 200 (مش 409) ----------
const before = (C.skippedReads() || []).reduce(function (a, r) { return a + r.n; }, 0);
const orig2 = D.db.prepare.bind(D.db);
D.db.prepare = (sql) => { if (String(sql).indexOf('FROM invoices') >= 0) throw new Error('no such table: invoices'); return orig2(sql); };
let mtErr = null, mtRes = null;
try { mtRes = C.status('C-NOBODY'); } catch (e) { mtErr = e; }
D.db.prepare = orig2;
ok(mtErr === null, 'جدول ناقص -> مفيش خطأ (الطلب يكمّل 200)', mtErr && String(mtErr.message).slice(0, 60));
ok(!!mtRes, 'وبيرجّع نتيجة عادية');
const after = (C.skippedReads() || []).reduce(function (a, r) { return a + r.n; }, 0);
ok(after === before + 1, 'التخطي اتعدّ (عدّاد ظاهر مش صامت)', { before: before, after: after });
ok(C.isMissingTable(new Error('no such table: invoices')) === true, 'isMissingTable بتعرف الحالة');
ok(C.isMissingTable(new Error('database is locked')) === false, 'وخطأ تاني مش تخطي');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
