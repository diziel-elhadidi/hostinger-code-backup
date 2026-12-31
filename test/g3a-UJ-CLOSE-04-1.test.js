'use strict';
// UJ-CLOSE-04-1 — الإقفال بيتوقف على المستندات الإجبارية لنوع العربية بس.
// مستند إضافي (مش من بنود المنع) مايوقفش الإقفال، والنزاع المفتوح مايمنعش الإقفال (UJ-DISP-10-1).
const DIR = require('./_drill').mk('closedocs-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('closedocs');
const CD = require('../closedocs');
const DG = require('../docsgate');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };
const throws = (fn) => { try { fn(); return null; } catch (e) { return e; } };

try {
  const TYPE = 'جامبو';
  H.ins('trucks', { code: 'TRK-CD', head_plate: 'س ص ع 8001', type: TYPE, status: 'متاحة', tons: 25 });
  H.ins('operations', { code: 'OP-CD1', truck: 'TRK-CD', status: 'تم التسليم', start_date: '2026-12-28', delivery_date: '2026-12-29' });
  const required = DG.requiredFor(TYPE) || [];

  // ١) من غير مستندات ⇒ ممنوع الإقفال بسبب المستندات الإجبارية
  const r1 = CD.review('OP-CD1');
  ok(r1.can_close === false, '١) من غير مستندات: الإقفال ممنوع', JSON.stringify({ can_close: r1.can_close, blocking: r1.blocking }));
  ok(Array.isArray(r1.blocking) && r1.blocking.length === required.length, '٢) بنود المنع = المستندات الإجبارية لنوع العربية', JSON.stringify({ req: required.length, blocking: r1.blocking.length }));
  // وضع بوابة closedocs (warngate): «منع» = رمي ٤٠٠ · «تحذير/إيقاف» = نفس النتيجة بعلامة would_block.
  const e1 = throws(() => CD.assertClose('OP-CD1'));
  const blockedLoud = !!e1 && e1.status === 400 && /ناقص مستند إجباري/.test(String(e1.message));
  let blockedSoft = null; try { blockedSoft = CD.assertClose('OP-CD1'); } catch (x) { }
  ok(blockedLoud || (blockedSoft && blockedSoft.would_block === true), '٣) assertClose بيرفض برسالة واضحة (منع أو would_block)', (e1 && e1.message) || JSON.stringify(blockedSoft && { would_block: blockedSoft.would_block, mode: blockedSoft.mode }));

  // ٢) مستند إضافي مش من بنود المنع مايوقفش الإقفال ولا يكمّل الناقص
  H.ins('attachments', { entity: 'trucks', ref_code: 'TRK-CD', kind: 'مستند إضافي مش مطلوب', name: 'x.pdf', stored: 'x.pdf' });
  const r2 = CD.review('OP-CD1');
  ok(r2.can_close === false, '٤) المستند الإضافي لوحده ما بيفتحش الإقفال', r2.can_close);
  ok(r2.other.length === 1, '٥) والمستند الإضافي بيتعرض كملاحظة مش كبند منع', JSON.stringify(r2.other));

  // ٣) كل المستندات الإجبارية موجودة ⇒ ينفع نقفل
  for (const k of required) H.ins('attachments', { entity: 'trucks', ref_code: 'TRK-CD', kind: k, name: k + '.pdf', stored: k + '.pdf' });
  const r3 = CD.review('OP-CD1');
  ok(r3.can_close === true && r3.blocking.length === 0, '٦) لما الإجباري كامل: الإقفال مسموح', JSON.stringify(r3.blocking));
  let a3 = null; try { a3 = CD.assertClose('OP-CD1'); } catch (e) { a3 = { err: e.message }; }
  ok(a3 && a3.can_close === true, '٧) وassertClose بيعدّي (can_close)', JSON.stringify(a3 && { can_close: a3.can_close, err: a3.err }));

  // ٤) النزاع المفتوح مايمنعش الإقفال
  H.D.db.prepare('UPDATE operations SET dispute_open=1, dispute_deadline=? WHERE code=?').run('2027-01-15', 'OP-CD1');
  const r4 = CD.review('OP-CD1');
  ok(r4.can_close === true, '٨) نزاع مفتوح: الإقفال لسه مسموح', r4.can_close);
  ok(r4.dispute.open === true && /مابيمنعش الإقفال/.test(String(r4.dispute_ar || '')), '٩) والنزاع ظاهر بالنص إنه مايمنعش', r4.dispute_ar);
  let a4 = null; try { a4 = CD.assertClose('OP-CD1'); } catch (e) { a4 = { err: e.message }; }
  ok(a4 && a4.can_close === true, '١٠) وassertClose بيعدّي رغم النزاع', JSON.stringify(a4 && { can_close: a4.can_close, err: a4.err }));

  // ٥) نقلة مش موجودة ⇒ ٤٠٤
  const e5 = throws(() => CD.review('OP-NONE'));
  ok(!!e5 && e5.status === 404, '١١) نقلة مش موجودة ⇒ ٤٠٤', e5 && e5.status);
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
