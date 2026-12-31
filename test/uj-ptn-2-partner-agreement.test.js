'use strict';
// ============================================================================
// test/uj-ptn-2-partner-agreement.test.js — بند UJ-PTN-2 «الاتفاقية وشروطها»
//   بيثبت على موديول partneragreement.js الحقيقي (راوت /api/partner-agreement):
//   نص الاتفاقية ببنودها ونسختها · فتح اتفاقية لوكيل · قبول موثّق (مين وامتى ومن أي IP) ·
//   منع القبول المكرر · رفض نسخة قديمة · وحالة «مقبول/ناقص» للوكيل.
// التشغيل: node test/uj-ptn-2-partner-agreement.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const throws = (fn, re, l) => { let e = null; try { fn(); } catch (x) { e = x; } ok(!!e && (!re || re.test(e.message)), l, e && e.message); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagree-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
const audits = [];
const PA = require('../partneragreement').setDb({ db, now: () => '2026-12-31T14:00:00Z', audit: (u, a, e, c, d) => audits.push({ u, a, d }) });

// ١) نص الاتفاقية
const t = PA.terms();
eq(t.version, PA.VERSION, 'النسخة الحالية ظاهرة');
ok(t.clauses.length >= 6, 'الاتفاقية فيها ٦ بنود على الأقل', t.clauses.length);
ok(t.clauses.some(c => /التحصيل/.test(c.title)), 'فيها بند التحصيل (مفيش تحصيل نقدي)');
ok(t.clauses.some(c => /سرية/.test(c.title)), 'وفيها بند سرية الأسعار');
throws(() => PA.terms('2019-01-01'), /نسخة الاتفاقية غير متاحة/, 'نسخة قديمة مش متاحة');

// ٢) فتح اتفاقية
throws(() => PA.openAgreement({}, { username: 'admin1' }), /الوكيل مطلوب/, 'فتح من غير وكيل بيترفض');
const a1 = PA.openAgreement({ agent: 'AG-005' }, { username: 'admin1' });
eq(a1.status, 'مسودة', 'الاتفاقية بتبدأ مسودة');
eq(a1.version, PA.VERSION, 'وبنسخة الشروط الحالية');
const a2 = PA.openAgreement({ agent: 'AG-005' }, { username: 'admin1' });
eq(a2.id, a1.id, 'فتح تاني لنفس الوكيل بيرجّع نفس الاتفاقية (مش تكرار)');

// ٣) القبول موثّق
const acc = PA.accept(a1.id, { username: 'agent-5' }, '41.33.1.9');
eq(acc.status, 'مقبولة', 'القبول بيسجل «مقبولة»');
eq(acc.accepted_by, 'agent-5', 'ومين قبل');
eq(acc.accepted_at, '2026-12-31T14:00:00Z', 'وامتى');
eq(acc.accepted_ip, '41.33.1.9', 'ومن أي IP');
ok(audits.some(x => x.a === 'partner_agreement_accept'), 'وفي سطر تدقيق للقبول');
throws(() => PA.accept(a1.id, { username: 'agent-5' }, '41.33.1.9'), /مقبولة بالفعل/, 'قبول تاني بيترفض');
throws(() => PA.accept(a1.id, {}, ''), /لازم تسجيل دخول/, 'قبول من غير مستخدم بيترفض');

// ٤) الحالة
const st1 = PA.status('AG-005');
eq(st1.accepted, true, 'حالة الوكيل: مقبول');
eq(st1.required_version, PA.VERSION, 'وبنسخة حالية');
const st2 = PA.status('AG-999');
eq(st2.has_agreement, false, 'وكيل ملهوش اتفاقية: مفيش اتفاقية');
eq(st2.accepted, false, 'ومش مقبول');
db.prepare("UPDATE partner_agreements SET version='2020-01-01' WHERE id=?").run(a1.id);
const st3 = PA.status('AG-005');
eq(st3.accepted, false, 'لو النسخة اتغيرت: مش مقبول');
eq(st3.stale, true, 'ومعلّم إن الاتفاقية قديمة');

// ٥) ملغاة
db.prepare("UPDATE partner_agreements SET status='ملغاة' WHERE id=?").run(a1.id);
throws(() => PA.accept(a1.id, { username: 'agent-5' }, ''), /ملغاة/, 'قبول اتفاقية ملغاة بيترفض');

// ٦) الراوت
function ctx(role, method, p, u) {
  const out = { status: 0, body: null };
  return {
    out, req: { url: '/api/partner-agreement/terms', headers: {}, socket: { remoteAddress: '10.0.0.1' } }, res: {}, p, method, u: u || { role, username: role + '1' },
    send: (res, code, b) => { out.status = code; out.body = b; }, readBody: async () => ({ agent: 'AG-777' }),
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, nf: () => { const e = new Error('nf'); e.status = 404; throw e; }, bad: (m) => { const e = new Error(m); e.status = 400; throw e; }
  };
}
(async () => {
  const c1 = ctx('agent', 'GET', ['partner-agreement', 'terms']);
  ok(await PA.route(c1) === true && c1.out.body.clauses.length >= 6, 'الوكيل بيقرا نص الاتفاقية من الراوت', c1.out.status);
  const c2 = ctx('sales', 'POST', ['partner-agreement', 'open']);
  let denied = null; try { await PA.route(c2); } catch (e) { denied = e; }
  ok(!!denied && denied.status === 403, 'السيلز مايفتحش اتفاقية وكيل (٤٠٣)', denied && denied.message);
  const c3 = ctx('admin', 'POST', ['partner-agreement', 'open']);
  ok(await PA.route(c3) === true && c3.out.body.agent === 'AG-777', 'الأدمن بيفتح اتفاقية من الراوت', c3.out.body && c3.out.body.status);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
