'use strict';
// ============================================================================
// test/OFFER-ACCEPT-CODE-SILENT.test.js — ٢ يناير ٢٠٢٧ · بند OFFER-ACCEPT-CODE-SILENT
//   العيب: `sendAgreementCode` كان بيرجع صامت لو البريد مش متظبط (`if (!clientCode || !ML.config()) return;`)
//   ⇒ الكود ماكانش بيتصدر أصلًا ⇒ العميل مش قادر يأكّد الاتفاق ومحدش عارف ليه.
//   الإصلاح: الكود بيصدر في كل الأحوال · الإرسال محاولة منفصلة · الحالة والكود بيرجعوا للموظف في نفس الرد.
//   الفحص بيشغّل **الدوال الحقيقية** من server.js (مصدَّرة للاختبار زي prepare).
//   التشغيل: node test/OFFER-ACCEPT-CODE-SILENT.test.js
// ============================================================================
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-agrcode-0102');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const S = require(path.join(ROOT, 'server.js'));
const AC = require(path.join(ROOT, 'agreementcode'));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ok OFFER-ACCEPT-CODE-SILENT: ' + n); } else { fail++; console.log('✗ x OFFER-ACCEPT-CODE-SILENT: ' + n + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); } };
setTimeout(() => { console.log('✗ x OFFER-ACCEPT-CODE-SILENT: HARD TIMEOUT'); process.exit(3); }, 90000);

(async () => {
  try {
    D.db.prepare("INSERT INTO parties(code,name,type) VALUES('CL-9','عميل كود','عميل مباشر')").run();
    D.db.prepare("INSERT INTO users(username,name,role,active,created_at,party,email) VALUES('cli0102','عميل','portal',1,?,?,?)").run(Date.now(), 'CL-9', 'client0102@example.com');

    // ١) البريد مش متظبط: الحالة بتتحسب بالتزامن وبسبب واضح (مفيش رجوع صامت)
    const st1 = S.mailReady('CL-9');
    ok(st1 && st1.ok === false && st1.reason === 'mail_not_configured', '١) البريد مش متظبط ⇒ سبب واضح مش رجوع صامت', st1);

    // ٢) الكود بيصدر برضه — العميل مش واقف
    const ag = S.issueAgreementCode('OF-1', 5000);
    ok(ag && /^\d{6}$/.test(String(ag.code)), '٢) الكود بيصدر حتى لو الإرسال مستحيل', ag && ag.code);
    ok(AC.verify('OF-1', ag.code, 5000, 'cli0102', '127.0.0.1') === true, '٣) الكود الصادر بيأكّد الاتفاق فعلًا — مسار بديل شغال', null);

    // ٣) الإرسال محاولة منفصلة وبيرجع سبب لما يفشل
    const s1 = await S.sendAgreementCodeMail('OF-1', 'CL-9', ag.code, 5000, ag.expires_in_min);
    ok(s1 && s1.sent === false && s1.reason === 'mail_not_configured', '٤) محاولة الإرسال بترجع فشل + السبب', s1);

    // ٤) البريد متظبط ⇒ بيتبعت فعلًا لناس العميل
    const mp = require.resolve(path.join(ROOT, 'mail.js'));
    let sentTo = [];
    require.cache[mp] = { id: mp, filename: mp, loaded: true, exports: { config: () => ({ host: 'x' }), EMAIL_RE: /^[^@\s]+@[^@\s]+$/, render: (s, lines) => ({ text: lines.join('\n'), html: '<p>' + lines.join('<br>') + '</p>' }), send: async (arr) => { sentTo = arr.map(x => x.to); return { ok: true }; } } };
    const st2 = S.mailReady('CL-9');
    ok(st2 && st2.ok === true, '٥) البريد متظبط ⇒ الحالة جاهزة للإرسال', st2 && st2.reason);
    const ag2 = S.issueAgreementCode('OF-2', 7000);
    const s2 = await S.sendAgreementCodeMail('OF-2', 'CL-9', ag2.code, 7000, ag2.expires_in_min);
    ok(s2 && s2.sent === true, '٦) الإرسال بينجح لما البريد متظبط', s2);
    ok(sentTo.length === 1 && sentTo[0] === 'client0102@example.com', '٧) الإيميل راح لعميل العرض نفسه', JSON.stringify(sentTo));

    // ٥) الرد بيرجّع الحالة والكود للموظف (مش بيضيع)
    const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    ok(/out\.agreement_code = _ag\.code/.test(srv), '٨) الكود بيرجع في نفس الرد (الموظف يشوفه)', null);
    ok(/out\.agreement_code_sent = !!_st\.ok/.test(srv) && /out\.agreement_code_reason = _st\.reason/.test(srv), '٩) حالة الإرسال والسبب بيرجعوا في الرد', null);

    // ٦) الشاشة بتعرض الكود والسبب للموظف
    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/agreement_code_sent === false/.test(app), '١٠) شاشة العروض بتفحص حالة الإرسال');
    ok(/كود الموافقة ما اتبعتش/.test(app) && /نسخ الكود والرسالة/.test(app), '١١) الشاشة بتعرض الكود للموظف مع زرار نسخ الرسالة');
    ok(/mail_not_configured/.test(app) && /البريد مش متظبط/.test(app), '١٢) الشاشة بتقول السبب بلغة المستخدم (البريد مش متظبط)');
  } catch (e) { fail++; console.log('✗ x OFFER-ACCEPT-CODE-SILENT: استثناء — ' + (e && e.message)); }
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail || !pass ? 1 : 0);
})();
