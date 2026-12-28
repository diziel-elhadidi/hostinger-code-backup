'use strict';
// LEGAL-TEMPLATE-ENGINE (قرار محمد ٢٨ ديسمبر ٢٠٢٦) — محرك القوالب القانونية.
// المطلوب إثباته:
//   ١) المتغير بيتستبدل من الإعدادات صح (ومفيش {{ }} بتطلع في المستند)
//   ٢) التعديل بيتسجل بإصدار: مين · إمتى · إيه اللي اتغير، والإصدار القديم بيفضل محفوظ
//   ٣) المعاينة تطابق المنشور (الصفحة العامة بتترندر من نفس القالب)
//   ④) المستند المطبوع بياخد إصداره (سطر في legal_tpl_prints بالإصدار والمستخدم والبصمة)
//   ٥) تعديل قالب مايكسرش قالب تاني
//   ٦) الصفحة العامة والقالب من نفس المصدر (مفيش نسختين)
//   node test/legal-templates.test.js
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('legaltpl-');
const D = require('../db');
const T = require('../legaltpl');

let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const U = { username: 'lawyer_test', role: 'admin' };

function mkRes() {
  const r = { statusCode: 200, headers: {}, body: null };
  r.writeHead = (c, hd) => { r.statusCode = c; Object.assign(r.headers, hd || {}); };
  r.end = (b) => { r.body = b; };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  return r;
}
const send = (res, code, body) => { res.statusCode = code; res.body = body; return body; };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m || 'not found'); e.status = 404; return e; };

async function call(method, p, body, url) {
  const res = mkRes();
  const req = { url: url || '/' + p.join('/'), _body: body || {} };
  const readBody = async () => req._body;
  await T.route({ req, res, p, method, u: U, send, readBody, bad, forbid, nf });
  return res;
}
const list = async () => (await call('GET', ['legal-templates'])).body;
const get = async (code) => (await call('GET', ['legal-templates', code])).body;

(async () => {
  // ---------- ٠) القايمة ----------
  const L = await list();
  ok('قايمة القوالب بترجع مجموعات', Array.isArray(L.groups) && L.groups.length >= 3, JSON.stringify(L.groups && L.groups.map((g) => g.code)));
  ok('قايمة القوالب فيها العقود والصفحات والمطبوعات', ['contract', 'print', 'site'].every((k) => L.rows.some((r) => r.kind === k)), JSON.stringify(L.rows.map((r) => r.code)));

  // ---------- ١) المتغير بيتستبدل ----------
  const c = await get('AGR-C-v4');
  ok('١) القالب محفوظ بمتغيرات مش نص مدفون', /\{\{company_name\}\}/.test(c.doc.body) && !/شركة الشبكة العنكبوتية للنقل البري/.test(c.doc.body), 'body head: ' + String(c.doc.body).slice(0, 120));
  const r1 = T.render(c.doc.body, {}, c.doc.version);
  ok('١) اسم الشركة بيتحط من الإعدادات', r1.text.indexOf('شركة ' + T.settingsVars().company_name) > 0, String(r1.text).slice(0, 160));
  ok('١) مفيش {{ }} فاضلة بعد الرندر', !/\{\{/.test(r1.text), (r1.text.match(/\{\{[^}]*\}\}/g) || []).join(','));
  ok('١) صاحب الحساب البنكي اسم الشركة (قرار محمد)', r1.text.indexOf('باسم شركة ' + T.settingsVars().company_name) > 0);
  ok('١) الرقم البنكي من الإعدادات', r1.text.indexOf(T.settingsVars().bank_iban) > 0 && !!T.settingsVars().bank_iban);
  const before = c.doc.body;
  const r2 = T.render(before, { party_a: 'شركة العميل', party_b: 'الجهة المشغّلة', ref: 'OP-1' }, 3);
  ok('١) المتغيرات اللي بتيجي وقت الرندر بتتحط', r2.text.indexOf('شركة العميل') > 0 || r2.empty.indexOf('party_a') < 0);

  // ---------- ٢) التعديل بيتسجل بإصدار ----------
  const edited = before + '\n\n## ١٠. بند تجريبي للتيست\nسطر جديد للتجربة.\n';
  const w = await call('PUT', ['legal-templates', 'AGR-C-v4'], { body: edited, note: 'تيست: بند تجريبي' });
  ok('٢) الحفظ بيرجع إصدار جديد', w.body && w.body.version === (c.doc.version + 1), JSON.stringify(w.body));
  ok('٢) التغيير محسوب بالسطور', w.body && w.body.added >= 2 && w.body.removed === 0, JSON.stringify(w.body));
  const c2 = await get('AGR-C-v4');
  ok('٢) الإصدار الجديد هو الحالي', c2.doc.version === w.body.version && c2.doc.body === edited);
  ok('٢) الإصدارات فيها القديم والجديد', c2.versions.length >= 2 && c2.versions.some((v) => v.version === 1) && c2.versions.some((v) => v.version === w.body.version));
  const vNew = c2.versions.find((v) => v.version === w.body.version);
  ok('٢) الإصدار مسجل بمين وإمتى وملاحظة', vNew.changed_by === U.username && !!vNew.changed_at && /بند تجريبي/.test(vNew.note || ''), JSON.stringify(vNew));
  const same = await call('PUT', ['legal-templates', 'AGR-C-v4'], { body: edited, note: 'نفس النص' });
  ok('٢) حفظ نفس النص مابيعملش إصدار', same.body && same.body.unchanged === true, JSON.stringify(same.body));

  // ---------- ٥) تعديل قالب مايكسرش قالب تاني ----------
  const s1 = await get('AGR-S-v3');
  ok('٥) القالب التاني ما اتغيرش', s1.doc.version === 1 && s1.doc.body.indexOf('بند تجريبي للتيست') < 0);

  // ---------- ٣) المعاينة تطابق المنشور + ٦) نفس المصدر ----------
  const t0 = await get('SITE-TERMS');
  ok('٣) صفحة الشروط قالب في نفس المحرك', t0.doc.kind === 'site' && !!t0.doc.body, JSON.stringify(t0.doc && t0.doc.code));
  ok('٣) قبل النشر مفيش صفحة عامة من القالب', T.publicPage('/terms.html') === null);
  const marked = t0.doc.body.replace('</body>', '<!--TPL-TEST-MARK--></body>');
  await call('PUT', ['legal-templates', 'SITE-TERMS'], { body: marked, note: 'تيست نشر' });
  const t1 = await get('SITE-TERMS');
  let pubBlock = 0;
  try { await call('POST', ['legal-templates', 'SITE-TERMS', 'publish'], {}); } catch (e) { pubBlock = e.status || 0; }
  ok('٣) النشر مقفول عند الانحراف (409)', pubBlock === 409, String(pubBlock));
  await call('POST', ['legal-templates', 'SITE-TERMS', 'resolve'], { action: 'accept' });
  const pub = await call('POST', ['legal-templates', 'SITE-TERMS', 'publish'], {});
  ok('٣) النشر بيرجع نفس الإصدار الحالي', pub.body && pub.body.version === t1.doc.version, JSON.stringify(pub.body));
  const pv = await call('GET', ['legal-templates', 'SITE-TERMS', 'preview']);
  const publicHtml = T.publicPage('/terms.html');
  ok('٣) الصفحة العامة بقت من القالب', !!publicHtml && publicHtml.version === t1.doc.version, JSON.stringify(publicHtml && publicHtml.code));
  ok('٣) المعاينة والمنشور فيهم نفس النص', String(pv.body).indexOf('<!--TPL-TEST-MARK-->') > 0 && String(publicHtml.html).indexOf('<!--TPL-TEST-MARK-->') > 0);
  const expect = (() => { const st = D.getSettings() || {}; return require('../legaladdr').fill(T.render(marked, {}, t1.doc.version).text, st.company_address, st.company_phone); })();
  ok('٦) مصدر واحد: نص المنشور = نص القالب بعد الرندر ونفس الاستبدال', String(publicHtml.html) === expect, 'len ' + String(publicHtml.html).length + ' vs ' + expect.length);
  ok('٦) العلامات القديمة (__ADDR__) لسه بتتعامل', String(publicHtml.html).indexOf('__ADDR__') < 0);

  // ---------- ٤) المطبوع بياخد إصداره ----------
  // ٢٨ ديسمبر ٢٠٢٦: بعد أي تعديل من الشاشة القالب بيبقى مختلف عن ملف المستودع — الطباعة مقفولة لحد الحل.
  let driftBlock = 0;
  try { await call('GET', ['legal-templates', 'AGR-C-v4', 'print']); } catch (e) { driftBlock = e.status || 0; }
  ok('٤) الانحراف بيقفل الطباعة (409) مش تحذير وبس', driftBlock === 409, String(driftBlock));
  const rsv = await call('POST', ['legal-templates', 'AGR-C-v4', 'resolve'], { action: 'accept' });
  ok('٤) حل الانحراف (تثبيت القالب كمرجع) بيفتح الطباعة', rsv.body && rsv.body.ok === true, JSON.stringify(rsv.body));
  ok('٤) بعد الحل مفيش انحراف على AGR-C-v4', T.drift().every((x) => x.code !== 'AGR-C-v4'), JSON.stringify(T.drift().map((x) => x.code)));
  const pr = await call('GET', ['legal-templates', 'AGR-C-v4', 'print'], null, '/legal-templates/AGR-C-v4/print?ref=OP-77&party_a=X');
  ok('٤) الطباعة بترجع صفحة HTML', pr.statusCode === 200 && /text\/html/.test(pr.headers['Content-Type'] || ''), pr.statusCode + ' ' + (pr.headers['Content-Type'] || ''));
  ok('٤) المطبوع عليه الإصدار', String(pr.body).indexOf('إصدار ' + (c2.doc.version)) > 0, String(pr.body).slice(0, 200));
  const c3 = await get('AGR-C-v4');
  const lastPrint = (c3.prints || [])[0];
  ok('٤) الطباعة اتسجلت بالإصدار والمستخدم والمرجع', !!lastPrint && lastPrint.version === c2.doc.version && lastPrint.printed_by === U.username && lastPrint.ref === 'OP-77', JSON.stringify(lastPrint));
  ok('٤) الطباعة ليها بصمة للمحتوى', !!lastPrint && /^[0-9a-f]{16}$/.test(String(lastPrint.hash || '')));

  // ---------- صلاحيات ----------
  const res4 = mkRes();
  let blocked = false;
  try { await T.route({ req: { url: '/legal-templates' }, res: res4, p: ['legal-templates'], method: 'GET', u: { username: 'x', role: 'accountant' }, send, readBody: async () => ({}), bad, forbid, nf }); } catch (e) { blocked = (e.status === 403); }
  ok('صلاحيات: المحاسب ممنوع من القوالب القانونية', blocked);

  // ---------- ٧) مصدر واحد: المستندات التعاقدية بتقرا النص من legal_tpl ----------
  const C = require('../contractdocs');
  const cd = C.latest('AGR-C-v4');
  ok('٧) شاشة المستندات التعاقدية بتقرا النص من القالب (فيه متغير)', !!cd && /\{\{company_name\}\}/.test(String(cd.body || '')), String(cd && cd.body).slice(0, 80));
  ok('٧) النص مش نسخة مدفونة في contract_docs', !!cd && String(cd.tpl_version) === String(T.currentVersion('AGR-C-v4')), 'tpl=' + (cd && cd.tpl_version) + ' tplCur=' + T.currentVersion('AGR-C-v4'));
  const vBefore = T.currentVersion('AGR-C-v4');
  C.newVersion('AGR-C-v4', U, String(cd.body) + '\n\n## ١١. بند من شاشة المستندات\nسطر.\n');
  ok('٧) إصدار من شاشة المستندات بيتحفظ في القالب', T.currentVersion('AGR-C-v4') === vBefore + 1, vBefore + '→' + T.currentVersion('AGR-C-v4'));
  const cd2 = C.latest('AGR-C-v4');
  ok('٧) الصف الجديد مربوط بإصدار القالب الجديد', String(cd2.tpl_version) === String(T.currentVersion('AGR-C-v4')) && String(cd2.body).indexOf('بند من شاشة المستندات') > 0);
  ok('٧) الاعتماد القديم مابيسريش على نص جديد', C.canIssue('AGR-C-v4').ok === false && /اعتماد/.test(String(C.canIssue('AGR-C-v4').why || '')), JSON.stringify(C.canIssue('AGR-C-v4')));

  // ---------- ٨) كشف الانحراف بين القالب والملف ----------
  ok('٨) في حالة التزامن: مفيش انحراف على AGR-P-v1', T.drift().every((x) => x.code !== 'AGR-P-v1'), JSON.stringify(T.drift()));
  // الانحراف الحقيقي = حد عدّل ملف المستودع بعد ما القالب اتبنى منه/اتثبت كمرجع.
  const fsx = require('fs'), pathx = require('path');
  const f8 = pathx.join(__dirname, '..', 'docs', 'contracts', 'AGR-S-v3.md');
  const orig8 = fsx.readFileSync(f8, 'utf8');
  let d8 = [];
  try { fsx.writeFileSync(f8, orig8 + '\n\nسطر اتضاف في الملف بس\n'); d8 = T.drift().map((x) => x.code); }
  finally { fsx.writeFileSync(f8, orig8); }
  ok('٨) تعديل الملف في المستودع = انحراف ظاهر', d8.indexOf('AGR-S-v3') >= 0, JSON.stringify(d8));
  ok('٨) رجوع الملف لأصله = الانحراف بيختفي', T.drift().every((x) => x.code !== 'AGR-S-v3'), JSON.stringify(T.drift().map((x) => x.code)));
  const rsv2 = await call('POST', ['legal-templates', 'AGR-C-v4', 'resolve'], { action: 'accept' });
  ok('٨) حل الانحراف بيشيل التحذير', rsv2.body && rsv2.body.ok === true && T.drift().every((x) => x.code !== 'AGR-C-v4'));

  // ---------- ٩) PDF من السيرفر + الإرسال بموافقة ----------
  // (المحوّل ممكن يكون موجود أو لأ — التيست بيقبل الحالتين وبيتأكد إن الفشل واضح مش صامت)
  let pdf = null, pdfErr = null;
  try { const r = await call('POST', ['legal-templates', 'AGR-C-v4', 'pdf'], {}); pdf = r.body; } catch (e) { pdfErr = e; }
  if (pdf && pdf.ok) {
    ok('٩) توليد PDF رجع ملف ونسخة وبصمة', !!pdf.file && Number(pdf.version) === T.currentVersion('AGR-C-v4') && /^[0-9a-f]{16}$/.test(pdf.sha), JSON.stringify(pdf));
    ok('٩) PDF متسجل في السجل بالإصدار والبصمة', (await get('AGR-C-v4')).prints.some((x) => x.version === pdf.version && x.hash === pdf.sha && x.kind === 'pdf'));
    // توليد تاني لنفس الإصدار ونفس المتغيرات = نفس الملف، مش ملف جديد ومش صف جديد
    const pdf2 = (await call('POST', ['legal-templates', 'AGR-C-v4', 'pdf'], {})).body;
    const pdfRows = (await get('AGR-C-v4')).prints.filter((x) => x.kind === 'pdf' && x.version === pdf.version);
    ok('٩) نفس الإصدار ونفس المتغيرات بيرجع نفس الملف (reused)', pdf2 && pdf2.reused === true && pdf2.file === pdf.file && pdfRows.length === 1, JSON.stringify({ reused: pdf2 && pdf2.reused, same: pdf2 && pdf2.file === pdf.file, rows: pdfRows.length }));
    const dl = await call('GET', ['legal-templates', 'AGR-C-v4', 'pdf', pdf.file]);
    ok('٩) الملف بيتنزّل كـPDF', dl.statusCode === 200 && /application\/pdf/.test(dl.headers['Content-Type'] || ''), dl.statusCode + ' ' + (dl.headers['Content-Type'] || ''));
  } else {
    ok('٩) لو المحوّل مش موجود: 503 برسالة واضحة (مش فشل صامت)', !!pdfErr && pdfErr.status === 503 && /WKHTMLTOPDF|محرّك PDF/.test(String(pdfErr.message)), pdfErr && (pdfErr.status + ' ' + pdfErr.message));
    ok('٩) ولا بيتسجل أي PDF وهمي', !(await get('AGR-C-v4')).prints.some((x) => x.kind === 'pdf'));
  }
  // الإرسال: مفيش موافقة = مرفوض
  let sendNoApproval = 0;
  try { await call('POST', ['legal-templates', 'AGR-C-v4', 'send'], { to: 'client@dz-client.com', version: T.currentVersion('AGR-C-v4') }); } catch (e) { sendNoApproval = e.status || 0; }
  ok('٩) إرسال من غير موافقة = 400', sendNoApproval === 400, String(sendNoApproval));
  let sendBadVer = 0;
  try { await call('POST', ['legal-templates', 'AGR-C-v4', 'send'], { to: 'client@dz-client.com', version: 999, approved: true }); } catch (e) { sendBadVer = e.status || 0; }
  ok('٩) إرسال بإصدار غير الحالي = 409', sendBadVer === 409, String(sendBadVer));
  // إصدار جديد من غير PDF = ممنوع الإرسال
  const cv = await get('AGR-C-v4');
  await call('PUT', ['legal-templates', 'AGR-C-v4'], { body: String(cv.doc.body) + '\n\nسطر إصدار جديد\n', note: 'pdf test' });
  await call('POST', ['legal-templates', 'AGR-C-v4', 'resolve'], { action: 'accept' });
  let sendNoPdf = 0;
  try { await call('POST', ['legal-templates', 'AGR-C-v4', 'send'], { to: 'client@dz-client.com', version: T.currentVersion('AGR-C-v4'), approved: true }); } catch (e) { sendNoPdf = e.status || 0; }
  ok('٩) إرسال من غير PDF متولّد للإصدار = 409', sendNoPdf === 409, String(sendNoPdf));

  // ---------- ١٠) تنظيف ملفات الإصدارات القديمة ----------
  { const fsx = require('fs'), pathx = require('path');
    const dir = pathx.join(D.DATA_DIR, 'pdf');
    const old = pathx.join(dir, 'AGR-P-v1-v1-deadbeefdeadbeef.pdf');
    fsx.mkdirSync(dir, { recursive: true }); fsx.writeFileSync(old, '%PDF-1.4 test');
    D.db.prepare("INSERT INTO legal_tpl_prints(code,version,printed_by,printed_at,kind,ref,hash,vars) VALUES('AGR-P-v1',0,'t','2026-01-01T00:00:00.000Z','pdf','AGR-P-v1-v1-deadbeefdeadbeef.pdf','deadbeefdeadbeef','{}')").run();
    const pr = T.purgePdfs(30);
    ok('١٠) ملف إصدار قديم بيتشال بعد المدة', !fsx.existsSync(old), JSON.stringify(pr));
    ok('١٠) الصف بيفضل في السجل بعد التنظيف', !!D.db.prepare("SELECT 1 FROM legal_tpl_prints WHERE ref='AGR-P-v1-v1-deadbeefdeadbeef.pdf'").get());
    ok('١٠) مدة الاحتفاظ معلنة', pr.keep_days === 30 || pr.keep_days === 90, JSON.stringify(pr)); }

  console.log('\nlegal-templates: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL crash :: ' + (e && e.stack || e)); console.log('\nlegal-templates: ' + pass + ' passed, ' + (fail + 1) + ' failed'); process.exit(1); });
