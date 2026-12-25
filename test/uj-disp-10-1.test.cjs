'use strict';
// ============================================================================
// test/uj-disp-10-1.test.cjs — UJ-DISP-10-1: النزاع المفتوح مايمنعش الإقفال
//   العيب: قايمة البنود اللي بتمنع الفاتورة والإقفال مكانتش بتفرّق بين «مستند إجباري ناقص»
//   و«نزاع مفتوح» — فالنزاع كان بيتعامل كأنه مانع، أو ماكانش ظاهر خالص على مراجعة الإقفال.
//   الإصلاح: ee4175fb (closedocs.js). الدليل: على الأب بيفشل، على ee4175fb بيعدي.
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };
const stub = (rel, exports) => { let p = null; try { p = require.resolve(rel); } catch (e) { return false; } require.cache[p] = { id: p, filename: p, loaded: true, exports }; return true; };

const OPS = {
  'OP-DISPUTE': { code: 'OP-DISPUTE', truck: 'TR-1', dispute_open: 1, dispute_deadline: '2026-12-30' },
  'OP-CLEAN': { code: 'OP-CLEAN', truck: 'TR-1', dispute_open: 0 },
};
const TRUCKS = { 'TR-1': { code: 'TR-1', type: 'تريلا ستارة', head_plate: 'ط ط ج 1' } };
const ATTS = { 'TR-1': [{ kind: 'رخصة عربية' }, { kind: 'تأمين' }] };
stub('../db', {
  db: { prepare: (sql) => ({ get: (a) => (/FROM operations/.test(String(sql)) ? (OPS[a] || null) : /FROM trucks/.test(String(sql)) ? (TRUCKS[a] || null) : null), all: (k, c) => (c === 'TR-1' ? (ATTS['TR-1'] || []) : []), run: () => ({}) }), exec: () => {} },
  getRow: (t, code) => (t === 'operations' ? (OPS[code] || null) : t === 'trucks' ? (TRUCKS[code] || null) : null),
  getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noTest: () => '', now: () => '2026-12-25T00:00:00Z' });
stub('../drvgate', { requiredFor: () => ['رخصة عربية', 'تأمين'] });

let C = null, err = null;
try { C = require('../closedocs'); } catch (e) { err = e; }
ok(!!C && typeof C.review === 'function', 'UJ-DISP-10-1: مراجعة الإقفال موجودة (closedocs.review)', err && err.message);

let r = null, e1 = null;
try { r = C.review('OP-DISPUTE'); } catch (e) { e1 = e; }
ok(!e1 && r, 'UJ-DISP-10-1: المراجعة بترجع نتيجة للنقلة', e1 && String(e1.message).slice(0, 120));
ok(r && r.dispute && r.dispute.open === true, 'UJ-DISP-10-1: النزاع المفتوح ظاهر على المراجعة', r && r.dispute);
ok(r && /مابيمنعش الإقفال/.test(String(r.dispute_ar || '')), 'UJ-DISP-10-1: النص بيقول صريح إن النزاع مايمنعش الإقفال', r && r.dispute_ar);
ok(r && r.can_close === true, 'UJ-DISP-10-1: نزاع مفتوح + مستندات الإجباري مكتملة ⇒ الإقفال مسموح', r && { can_close: r.can_close, blocking: r.blocking });
ok(r && r.blocking.length === 0, 'UJ-DISP-10-1: النزاع مش من بنود المنع', r && r.blocking);

let r2 = null;
try { r2 = C.review('OP-CLEAN'); } catch (e) { r2 = null; }
ok(r2 && r2.dispute.open === false && /مفيش نزاع/.test(String(r2.dispute_ar || '')), 'UJ-DISP-10-1: نقلة من غير نزاع بتقول كده', r2 && r2.dispute_ar);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
