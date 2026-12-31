'use strict';
// ============================================================================
// test/DEF-239-incident-print.test.cjs — DEF-239 (UJ-DISP-14-5)
//   البند: «نموذج محضر وبلاغ جاهز للطباعة». المحضر كان بيتسجل كبيانات بس، ومفيش قالب طباعة.
//   الفحص: القالب بيطلع بترويسة الشركة وبكل عناصر الورق الرسمي (رقم المحضر · التاريخ · النوع ·
//   النقلة · العربية · الصور كمراجع)، عربي RTL، وفيه CSS طباعة، ومفيش أزرار على الورق.
//   node test/DEF-239-incident-print.test.cjs
// ============================================================================
const { boot, harness, seed } = require('./_ujops');
const { D } = boot('def-239-print');
const H = harness();
const s = seed(D);
const IS = require('../incidentscen');
const IP = require('../incidentprint');

let row = null, err = null;
try {
  IS.ensure();
  D.db.prepare("INSERT INTO incidents (code,date,type,title,operation,status,sc_police_no,sc_det_authority,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .run('INC-P239', '2026-12-31', Object.keys(IS.T || {})[0] || 'احتجاز', 'احتجاز العربية بالمحضر', String(s.op), 'مفتوح', '1234/2026', 'نيابة الساحل', D.now());
  row = D.db.prepare('SELECT code FROM incidents WHERE code=?').get('INC-P239');
} catch (e) { err = e.message; }
H.ok('DEF-239: سجل واقعة اتعمل', !!row, err || '');

let html = '', perr = null;
try { html = IP.printHtml('INC-P239'); } catch (e) { perr = e.message; }
H.ok('DEF-239: القالب بيطلع HTML', html.length > 400, perr || ('len=' + html.length));
H.ok('DEF-239: عربي RTL', /dir="rtl"/.test(html) && /lang="ar"/.test(html));
H.ok('DEF-239: فيه CSS طباعة', /@media print/.test(html));
H.ok('DEF-239: رقم المحضر ظاهر', /1234\/2026/.test(html));
H.ok('DEF-239: التاريخ بصيغة عربية (٣١/١٢/٢٠٢٦) مش ISO', /٣١\/١٢\/٢٠٢٦/.test(html) && !/2026-12-31/.test(html));
H.ok('DEF-239: رقم السجل مرة واحدة بس في الورقة', (String(html.split('</head>')[1] || '').match(/INC-P239/g) || []).length === 1);
H.ok('DEF-239: نوع الواقعة ظاهر', /نوع الواقعة/.test(html));
H.ok('DEF-239: نوع الواقعة بالعربي مش مفتاح داخلي', !/>DEATH</.test(html) && !/>DETENTION</.test(html));
H.ok('DEF-239: النقلة ظاهرة', new RegExp(String(s.op)).test(html));
H.ok('DEF-239: بند العربية موجود', /العربية/.test(html));
H.ok('DEF-239: الصور كمراجع (البند موجود في القالب ويظهر لما يكون فيه صور)', /صور كمراجع/.test(require('fs').readFileSync(require('path').join(__dirname,'..','incidentprint.js'),'utf8')) && (IS.view('INC-P239').photos === 0 ? true : /صور كمراجع/.test(html)));
H.ok('DEF-239: ترويسة الشركة', /نظام|company|ديزل/.test(html));
H.ok('DEF-239: مفيش أزرار على الورق', !/<button/i.test(html));
H.ok('DEF-239: خطوط توقيع', /توقيع/.test(html));
H.done();
