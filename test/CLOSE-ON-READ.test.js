'use strict';
// CLOSE-ON-READ — النقلة القديمة المسلمة بـPOD وclosed_at فاضي كانت مستحيل تتفوتر.
// الإقفال بقى بيتنادى من الفاتورة ومن قراءة النقلة — بنفس شرط pflow (بلا POD مفيش إقفال).
const fs = require('node:fs'); const path = require('node:path');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const R = path.join(__dirname, '..');
const rd = (f) => { try { return fs.readFileSync(path.join(R, f), 'utf8'); } catch (e) { return ''; } };
const pf = rd('pflow.js'), inv = rd('invoices.js'), sv = rd('server.js');

console.log('\n=== ١) ensureClosed واحدة، وشرطها زي ما هو');
ok(/function ensureClosed\(opCode, byUser, opts\)/.test(pf) && (pf.match(/function ensureClosed/g) || []).length === 1, 'ensureClosed معرّفة مرة واحدة');
ok(/if \(row\.closed_at\) return \{ ok: true, already: true/.test(pf), 'مقفولة ⇒ مفيش أي حاجة (idempotent)');
ok(/if \(!o\.delivered && String\(row\.status \|\| ''\) !== 'تم التسليم'\) return null;/.test(pf), 'مش مسلمة ⇒ مفيش إقفال');
ok(/const doc = podDocOf\(code\);\s*\n\s*if \(!doc\) return null;/.test(pf), 'مسلمة بلا POD ⇒ مفيش إقفال');

console.log('\n=== ٢) الفاتورة بتقفل قبل البوابة');
const iEnsure = inv.indexOf("require('./pflow').ensureClosed");
const iGate = inv.indexOf('INVOICE_TRIP_NOT_CLOSED');
ok(iEnsure > 0, 'invoices.js بتنادي ensureClosed');
ok(iEnsure > 0 && iGate > 0 && iEnsure < iGate, 'النداء قبل بوابة INVOICE_TRIP_NOT_CLOSED');
ok(/لازم تقفل النقلة الأول قبل إصدار الفاتورة/.test(inv), 'الرسالة والشرط ما اتغيّروش');

console.log('\n=== ٣) قراءة النقلة بتقفل كمان');
ok(/e === 'operations'\) \{\s*\n\s*try \{ const _ec = require\('\.\/pflow'\)\.ensureClosed/.test(sv), 'GET /api/operations/<op> بتنادي ensureClosed');
ok(/if \(_ec && _ec\.ok && !_ec\.already\)/.test(sv), 'بيتصرف بس لو الإقفال حصل دلوقتي');

console.log('\n=== ٤) السلوك الفعلي (الدالة المنشورة نفسها)');
const a = pf.indexOf('function ensureClosed('); const b = pf.indexOf('function backfillCount(');
let calls = [];
const mk = (row, hasDoc) => new Function('D', 'podDocOf', 'close', 'require', pf.slice(a, b) + '\nreturn ensureClosed;')(
  { db: { prepare: () => ({ get: () => row }) } },
  () => (hasDoc ? 'DOC-1' : null),
  (...x) => { calls.push(x); return { ok: true, closed_at: '2027-01-02' }; },
  () => ({ note: () => {} }));
let c1 = calls.length;
const closed = mk({ code: 'OP-1', status: 'تم التسليم', closed_at: '2027-01-01' }, true)('OP-1', 'sys');
ok(closed && closed.already === true && calls.length === c1, 'مقفولة ⇒ مفيش إقفال تاني');
const open = mk({ code: 'OP-2', status: 'تم التسليم', closed_at: '' }, true)('OP-2', 'sys');
ok(open && open.ok === true && calls.length === c1 + 1, 'مسلمة + POD + مفتوحة ⇒ اتقفلت');
const nopod = mk({ code: 'OP-3', status: 'تم التسليم', closed_at: '' }, false)('OP-3', 'sys');
ok(nopod === null && calls.length === c1 + 1, 'مسلمة بلا POD ⇒ لسه مفتوحة (مفيش إقفال)');
const notdel = mk({ code: 'OP-4', status: 'قيد التنفيذ', closed_at: '' }, true)('OP-4', 'sys');
ok(notdel === null && calls.length === c1 + 1, 'مش مسلمة ⇒ مفيش إقفال حتى لو فيه مستند');
const missing = mk(null, true)('OP-5', 'sys');
ok(missing === null, 'نقلة مش موجودة ⇒ null مش انفجار');

console.log('\n=== ٥) نافذة النزاع: القديمة من وقت التسليم مش من النهاردة');
const a2 = pf.indexOf('function deliveredAtOf('); const b2 = pf.indexOf('function close(');
const mkDl = (delivAt) => (a2 < 0 || b2 <= a2) ? (() => null) : new Function('D', 'iso', 'HOURS48', pf.slice(a2, b2) + '\nreturn deadlineFor;')(
  { db: { prepare: () => ({ get: () => (delivAt ? { e: delivAt } : null) }) } },
  (t) => new Date(t).toISOString(), 48 * 3600 * 1000);
const now48 = Date.now() + 48 * 3600 * 1000;
const live = Date.parse(mkDl(null)('OP-L', false) || 0);
ok(Math.abs(live - now48) < 5000, 'الإقفال الحيّ = now + ٤٨ (ماتلمسش)', { diff: live - now48 });
const old = '2026-10-04T10:00:00.000Z';   // تسليم من ٩٠ يوم
const retro = mkDl(old)('OP-OLD', true);
ok(retro === new Date(Date.parse(old) + 48 * 3600 * 1000).toISOString(), 'القديمة = التسليم + ٤٨', retro);
ok(Date.parse(retro) < Date.now(), 'النافذة القديمة فاتت (مش مفتوحة من النهاردة)');
ok(mkDl(null)('OP-X', true) === null, 'وقت التسليم مش معروف ⇒ dispute_deadline فاضي (مش ٤٨ من النهاردة)');
ok(/dispute_deadline=COALESCE\(dispute_deadline,\?\)/.test(pf), 'مابيدوسش على نافذة موجودة');
ok(/\{ retro: true \}/.test(pf), 'ensureClosed بتمرر retro');
ok(!/deliveredAtOf[\s\S]{0,400}updated_at/.test(pf), 'الوقت مش من updated_at');

console.log('\n' + (FAILS.length ? '✗ فشل ' + FAILS.length + ' / نجح ' + PASS : '✓ كله نجح — ' + PASS + ' فحص'));
process.exit(FAILS.length ? 1 : 0);
