'use strict';
// ============================================================================
// UJ-AQH-8 · 8.1 · 8.2 · 8.3 — محرك شروط قبول المرشح
//   node test/uj-candidate-rules.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-uja qh'.replace(' ', ''));
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
      drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
      envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try {
  const pp = require.resolve('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } };
} catch (e) {}

const D = require('../db');
const CR = require('../candrules');
const AA = require('../appapi');
const OB = require('../onboard');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const bad = (m) => Object.assign(new Error(m), { status: 400 });

// متقدم سائق: بطاقة الرقم القومي معتمدة، رخصة القيادة مرفوعة ولسه ما اتعتمدتش
const uid = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,created_at) VALUES('cand-1','مرشح سائق','applicant','s','h',1,?)").run(D.now()).lastInsertRowid);
const sid = Number(D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,status,created_at) VALUES(?,?,?,?,?,?)").run(uid, 'driver', 'مرشح سائق', '01000000401', 'بانتظار المراجعة', D.now()).lastInsertRowid);
const mkDoc = (title, status, stored) => D.db.prepare('INSERT INTO signup_docs(signup_id,title,status,optional,stored) VALUES(?,?,?,0,?)').run(sid, title, status, stored || null);
mkDoc('بطاقة الرقم القومي', 'معتمد', 's1.pdf');
const lic = mkDoc('رخصة القيادة', 'مرفوع', 's2.pdf');

const uAdmin = { id: 999, username: 'qa-admin', name: 'QA', role: 'admin', perms: '{}' };

(async () => {
  // ---------- UJ-AQH-8: شروط إجبارية ----------
  await t('UJ-AQH-8 الشروط الإجبارية بتمنع القبول لما تكون ناقصة', () => {
    const r = CR.canAccept(sid);
    ok(r.ok === false, 'القبول عدّى والإجباري ناقص');
    ok(/رخصة القيادة/.test(r.why), 'الرسالة مش بتسمّي الشرط الناقص: ' + r.why);
    ok(r.evaluate.mandatory_missing.length === 1, 'عدد الناقص: ' + r.evaluate.mandatory_missing.length);
  });

  await t('UJ-AQH-8 القبول بيمشي لما الإجباري كامل', () => {
    D.db.prepare("UPDATE signup_docs SET status='معتمد' WHERE id=?").run(lic.lastInsertRowid);
    const r = CR.canAccept(sid);
    ok(r.ok === true, 'القبول اتمنع بعد ما الإجباري كمّل: ' + r.why);
  });

  // ---------- UJ-AQH-8.1: شروط تفضيلية بتزوّد النسبة ----------
  await t('UJ-AQH-8.1 الشروط التفضيلية بتزوّد نسبة المرشح', () => {
    const before = CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(sid));
    ok(before.percent === 0, 'نسبة البداية مش صفر: ' + before.percent);
    CR.add({ kind: 'driver', level: 'preferred', field: 'doc_uploaded', op: 'exists', value: 'فيش جنائي', weight: 30, note: 'فيش جنائي', by: 'qa-admin', bad });
    const mid = CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(sid));
    ok(mid.percent === 0, 'اتحسبت نسبة لمستند مش مرفوع: ' + mid.percent);
    mkDoc('فيش جنائي', 'مرفوع', 's3.pdf');
    const after = CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(sid));
    ok(after.percent > mid.percent, 'النسبة ما زادتش بعد رفع المستند: ' + mid.percent + ' → ' + after.percent);
    ok(after.preferred_hits.some((x) => x.value === 'فيش جنائي'), 'الشرط التفضيلي مش محسوب');
    ok(after.decision === 'accept', 'القرار غلط: ' + after.decision);
  });

  // ---------- UJ-AQH-8.2: شروط مانعة ----------
  await t('UJ-AQH-8.2 الشرط المانع بيرفض فورًا', () => {
    D.db.prepare('UPDATE signups SET agent=? WHERE id=?').run('AG-X', sid);
    const add = CR.add({ kind: 'driver', level: 'blocking', field: 'agent', op: 'exists', value: null, weight: 0, note: 'مرشح تابع لوكيل — للمراجعة اليدوية', by: 'qa-admin', bad });
    const ev = CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(sid));
    ok(ev.decision === 'reject', 'القرار مش رفض: ' + ev.decision);
    ok(ev.blocking_hits.length === 1, 'المانع مش محسوب');
    const r = CR.canAccept(sid);
    ok(r.ok === false && /مانع/.test(r.why), 'القبول عدّى والمانع متحقق: ' + r.why);
    // إطفاء الشرط يرجّع القبول
    CR.toggle({ id: add.id, active: false, by: 'qa-admin' });
    ok(CR.canAccept(sid).ok === true, 'بعد إطفاء المانع القبول لسه ممنوع');
  });

  // ---------- UJ-AQH-8.3: قاعدة القبول في مسار التفعيل ----------
  await t('UJ-AQH-8.3 مسار التفعيل بيرفض لما الإجباري ناقص (رسالة واضحة)', async () => {
    D.db.prepare("UPDATE signup_docs SET status='مرفوع' WHERE id=?").run(lic.lastInsertRowid);
    let out = null, code = 200;
    const ctx = {
      req: { url: '/api/signups/' + sid + '/approve', headers: {} }, res: {}, url: new URL('http://x/api/signups/' + sid + '/approve'),
      p: ['signups', String(sid), 'approve'], method: 'POST', u: uAdmin,
      send: (r, c, b) => { out = b; code = c; },
      readBody: async () => ({}),
      bad: (m) => Object.assign(new Error(m), { status: 400 }),
      forbid: (m) => Object.assign(new Error(m), { status: 403 }),
      nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }),
    };
    try { await OB.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
    ok(code === 400, 'التفعيل ما اترفضش: ' + code + ' ' + JSON.stringify(out).slice(0, 200));
    ok(/رخصة القيادة|الشروط الإجبارية/.test((out && out.error) || ''), 'رسالة الرفض مش من محرك الشروط: ' + (out && out.error));
  });

  await t('UJ-AQH-8.3 لما الشروط تكمل، الرفض بيتغيّر من سبب الشروط (مش بيرجع 400 شروط)', () => {
    D.db.prepare("UPDATE signup_docs SET status='معتمد' WHERE id=?").run(lic.lastInsertRowid);
    const r = CR.canAccept(sid);
    ok(r.ok === true, 'القبول لسه ممنوع: ' + r.why);
  });

  // ---------- الراوت ----------
  await t('UJ-AQH-8 الشروط بتتقرا من الـAPI (قايمة + فحص مرشح)', async () => {
    let list = null, check = null, code = 200, code2 = 200;
    const mk = (pp) => {
      let out = null, c2 = 200;
      const ctx = {
        req: { url: '/api/' + pp.join('/'), headers: {} }, res: {}, url: new URL('http://x/api/' + pp.join('/')), p: pp, method: 'GET', u: uAdmin,
        send: (r, c, b) => { out = b; c2 = c; }, readBody: async () => ({}),
        bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }),
      };
      return AA.route(ctx).then(() => ({ code: c2, out })).catch((e) => ({ code: e.status || 500, out: { error: e.message } }));
    };
    const a = await mk(['cand-rules']);
    ok(a.code === 200 && a.out && Array.isArray(a.out.rules) && a.out.rules.length > 0, 'قايمة الشروط مش راجعة');
    const b = await mk(['cand-rules', 'check', String(sid)]);
    ok(b.code === 200 && b.out && b.out.decision, 'فحص المرشح مش راجع: ' + JSON.stringify(b).slice(0, 200));
    ok(typeof b.out.percent === 'number' && b.out.ok === true, 'الفحص ناقص النسبة/القرار');
  });

  await t('UJ-AQH-8.2 الشروط المانعة بتتسجل في سجل التدقيق', () => {
    const rows = D.db.prepare("SELECT action FROM audit WHERE action IN ('cand_rule_add','cand_rule_off')").all();
    ok(rows.length >= 2, 'سجل التدقيق مفيهوش تعديل الشروط');
  });

  // ===== نفس المحرك للنواع التانية: وكيل (AQA-7) · مالك (AQO-8) · سائق (AQD-7) · عميل (AQC-8) =====
  const mkSignup = (kind, extra) => {
    const uid2 = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,created_at) VALUES(?,?, 'applicant','s','h',1,?)").run('c-' + kind + '-' + Math.random().toString(36).slice(2, 6), 'مرشح ' + kind, D.now()).lastInsertRowid);
    return Number(D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,supplier_class,email,note,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
      .run(uid2, kind, 'مرشح ' + kind, '01000000333', extra && extra.supplier_class || null, extra && extra.email || null, extra && extra.note || null, 'بانتظار المراجعة', D.now()).lastInsertRowid);
  };
  const doc = (sid2, title, status) => D.db.prepare('INSERT INTO signup_docs(signup_id,title,status,optional) VALUES(?,?,?,0)').run(sid2, title, status);

  await t('UJ-AQA-7 الوكيل: السجل التجاري والبطاقة الضريبية إجباريين على نفس المحرك', () => {
    const s2 = mkSignup('agent', { email: 'a@x.com' });
    const r1 = CR.canAccept(s2);
    ok(r1.ok === false && /السجل التجاري/.test(r1.why), 'الوكيل اتحسب مقبول من غير سجل تجاري: ' + (r1.why || 'ok'));
    doc(s2, 'السجل التجاري', 'معتمد'); doc(s2, 'البطاقة الضريبية', 'معتمد');
    ok(CR.canAccept(s2).ok === true, 'الوكيل لسه مرفوض بعد المستندات');
  });

  await t('UJ-AQA-7.1 التفضيلي بيزوّد نسبة الوكيل', () => {
    const s2 = mkSignup('agent', { email: 'b@x.com', note: 'وكيل شحن' });
    doc(s2, 'السجل التجاري', 'معتمد'); doc(s2, 'البطاقة الضريبية', 'معتمد');
    const ev = CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(s2));
    ok(ev.percent > 0, 'نسبة الوكيل مش بتزيد بالتفضيلي: ' + ev.percent);
  });

  await t('UJ-AQA-7.2 المانع بيشتغل على الوكيل كمان', () => {
    const s2 = mkSignup('agent', { email: 'c@x.com' });
    doc(s2, 'السجل التجاري', 'معتمد'); doc(s2, 'البطاقة الضريبية', 'معتمد');
    const a = CR.add({ kind: 'agent', level: 'blocking', field: 'email', op: 'exists', value: null, weight: 0, note: 'بريد مكرر', by: 'qa', bad });
    ok(CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(s2)).decision === 'reject', 'المانع مش شغال على الوكيل');
    CR.toggle({ id: a.id, active: false, by: 'qa' });
  });

  await t('UJ-AQO-8 المالك (مورد تصنيف «فرد»): مستنداته إجبارية', () => {
    const s2 = mkSignup('supplier', { supplier_class: 'فرد' });
    const r1 = CR.canAccept(s2);
    ok(r1.ok === false && /رخصة العربية|بطاقة الرقم القومي/.test(r1.why), 'المالك عدّى من غير مستنداته: ' + (r1.why || 'ok'));
    doc(s2, 'بطاقة الرقم القومي', 'معتمد'); doc(s2, 'رخصة عربية', 'معتمد'); doc(s2, 'التأمين', 'معتمد');
    ok(CR.canAccept(s2).ok === true, 'المالك لسه مرفوض بعد المستندات');
  });

  await t('UJ-AQO-8 قواعد المالك مش بتتطبق على المورد العام (النطاق بيفرّق)', () => {
    const s2 = mkSignup('supplier', { supplier_class: 'عام' });
    const ev = CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(s2));
    ok(ev.mandatory_missing.length === 0, 'قواعد المالك اتطبقت على مورد عام: ' + JSON.stringify(ev.mandatory_missing));
  });

  await t('UJ-AQO-8.1 تفضيلي المالك: أكثر من عربية بيزوّد النسبة', () => {
    const s2 = mkSignup('supplier', { supplier_class: 'فرد' });
    doc(s2, 'بطاقة الرقم القومي', 'معتمد'); doc(s2, 'رخصة عربية', 'معتمد'); doc(s2, 'التأمين', 'معتمد');
    const before = CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(s2)).percent;
    D.db.prepare('UPDATE signups SET trucks_count=3 WHERE id=?').run(s2);
    const after = CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(s2)).percent;
    ok(after > before, 'النسبة ما زادتش بعد تسجيل عربيات: ' + before + ' → ' + after);
  });

  await t('UJ-AQD-7 قواعد السائق بتتطبق على نوع «سائق» (نفس المحرك)', () => {
    const s2 = mkSignup('driver');
    const ev = CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(s2));
    ok(ev.mandatory_missing.some((x) => /رخصة القيادة/.test(x.note || '')), 'قواعد السائق مش شغالة على النوع');
  });

  await t('UJ-AQC-8 العميل: الموبايل إجباري، والبريد والملاحظات تفضيليين', () => {
    const s2 = mkSignup('client');
    ok(CR.canAccept(s2).ok === true, 'العميل اتمنع والموبايل موجود');
    const before = CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(s2)).percent;
    D.db.prepare("UPDATE signups SET email='cl@x.com', note='عميل جملة' WHERE id=?").run(s2);
    const after = CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(s2)).percent;
    ok(after > before, 'النسبة ما زادتش للعميل: ' + before + ' → ' + after);
  });

  // ---------- UJ-AQO-8.3: قاعدة القبول للملاك ----------
  await t('UJ-AQO-8.3 المالك: مفيش قبول قبل مستنداته الإجبارية', () => {
    const s2 = mkSignup('supplier', { supplier_class: 'فرد' });
    const r = CR.canAccept(s2);
    ok(r.ok === false, 'المالك اتحسب مقبول من غير مستندات');
    ok(r.evaluate.decision === 'hold', 'القرار: ' + r.evaluate.decision);
    ok(/بطاقة الرقم القومي|رخصة عربية|التأمين/.test(r.why), 'الرسالة مش بتسمّي المستند الناقص: ' + r.why);
  });

  await t('UJ-AQO-8.3 المالك: لما الإجباري يكمل القبول بيمشي', () => {
    const s2 = mkSignup('supplier', { supplier_class: 'فرد' });
    doc(s2, 'بطاقة الرقم القومي', 'معتمد'); doc(s2, 'رخصة عربية', 'معتمد'); doc(s2, 'التأمين', 'معتمد');
    const r = CR.canAccept(s2);
    ok(r.ok === true, 'القبول لسه ممنوع: ' + r.why);
    ok(r.evaluate.decision === 'accept', 'القرار: ' + r.evaluate.decision);
  });

  await t('UJ-AQO-8.3 المالك: شرط مانع بيوقف القبول فورًا حتى لو الإجباري كامل', () => {
    const s2 = mkSignup('supplier', { supplier_class: 'فرد', note: 'مالك مسجل' });
    doc(s2, 'بطاقة الرقم القومي', 'معتمد'); doc(s2, 'رخصة عربية', 'معتمد'); doc(s2, 'التأمين', 'معتمد');
    const a = CR.add({ kind: 'supplier', level: 'blocking', field: 'note_filled', op: 'exists', value: null, weight: 0, note: 'مالك عليه ملاحظات — مراجعة يدوية', by: 'qa', bad });
    const ev = CR.evaluate(D.db.prepare('SELECT * FROM signups WHERE id=?').get(s2));
    ok(ev.decision === 'reject' && ev.blocking_hits.length === 1, 'المانع مش شغال على المالك: ' + ev.decision);
    const r = CR.canAccept(s2);
    ok(r.ok === false && /مانع/.test(r.why), 'القبول عدّى والمانع متحقق: ' + r.why);
    CR.toggle({ id: a.id, active: false, by: 'qa' });
    ok(CR.canAccept(s2).ok === true, 'بعد إطفاء المانع القبول لسه ممنوع');
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
