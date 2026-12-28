'use strict';
// ============================================================================
// COMPUTE-CACHE-NEW-PARTY — عميل جديد يتكتب بعد ما computeAll اتبنت ⇒ لازم يظهر فورًا.
//   العَرَض (main ١٠:٢٩م): `compute.statement('CL-RF')` بيرجّع null لأن `computeAll().maps.par` فاضية
//   (size = 0) رغم إن صف العميل موجود في parties — كاش مبني قبل الكتابة ومحدش بطّله.
//   التشخيص: compute.js:187 بيقفل على D.getVersion()؛ db.js:652 bump() هو الإبطال الوحيد.
//   المسارات الحقيقية (insert/update/remove في db.js) بتنادي bump — اللي ماكانش بينادي هو الكاتب المباشر
//   في الهارنس (test/_evharness.js:70 ins) اللي كان بيكتب SQL خام من غير إبطال.
//   node test/compute-cache-new-party-1228.test.js
// ============================================================================
const H = require('./_evharness').boot('cacheparty');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'COMPUTE-CACHE-NEW-PARTY: ' + l, x);
const D = H.D, ins = H.ins;
const K = require('../compute');

// ١) نبني كاش على داتابيز فاضية
K.computeAll();
H.ok(K.computeAll().maps.par.size === 0, 'الكاش اتبنى على داتابيز فاضية (٠ أطراف)', K.computeAll().maps.par.size);

// ٢) إثبات العيب القديم: كتابة SQL خام من غير bump ⇒ الكاش القديم بيفضل (العميل مش موجود)
D.db.prepare("INSERT INTO parties(code,type,name,status,approval,credit_limit,is_test) VALUES('CL-RAW','عميل مباشر','خام','نشط','معتمد',0,0)").run();
const rawSeen = K.computeAll().maps.par.has('CL-RAW');
H.ok(rawSeen === false, 'قبل الإصلاح: كتابة من غير bump ⇒ computeAll لسه شايف ٠ أطراف (ده اللي وقّع UJ-DEP-30)', rawSeen);

// ٣) الإبطال بيرجّع الصف فورًا
D.bump();
H.ok(K.computeAll().maps.par.has('CL-RAW') === true, 'بعد bump: الصف ظاهر في maps.par', K.computeAll().maps.par.size);

// ٤) الهارنس بقى يبطل الكاش عند الكتابة: عميل جديد بعد كاش مبني ⇒ ظاهر + statement بيرجّع سطور
K.computeAll();
ins('parties', { code: 'CL-RF', type: 'عميل مباشر', name: 'عميل استرداد', status: 'نشط', approval: 'معتمد', credit_limit: 500000, is_test: 0 });
ins('offers', { code: 'OF-RF', date: '2026-12-20', client: 'CL-RF', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', tons: 20, trucks_needed: 1, price: 50000, unit_price: null, currency: 'جنيه', s_currency: 'جنيه', pay_terms: 'كاش', is_test: 0 });
ins('operations', { code: 'OP-RF', offer: 'OF-RF', status: 'منفذة', start_date: '2026-12-21', tons: 20, c_rate: 50000, c_cur: 'جنيه', s_cur: 'جنيه', is_test: 0 });
H.ok(K.computeAll().maps.par.has('CL-RF') === true, 'الهارنس بيكتب عميل جديد بعد كاش ⇒ ظاهر في maps.par', K.computeAll().maps.par.size);
const st = K.statement('CL-RF');
H.ok(st !== null, 'statement(CL-RF) مابيرجّعش null', st === null ? 'null' : 'ok');
H.ok(st && Array.isArray(st.lines) && st.lines.length >= 1, 'وفيه سطور (النقلة ظاهرة)', st && (st.lines || []).length);

// ٥) مسار المنتج الحقيقي: D.insert بينادي bump لوحده
K.computeAll();
D.insert('parties', { code: 'CL-PROD', type: 'عميل مباشر', name: 'عميل المنتج', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 }, 'test');
H.ok(K.computeAll().maps.par.has('CL-PROD') === true, 'D.insert (مسار المنتج) بيبطل الكاش لوحده — العميل ظاهر فورًا', K.computeAll().maps.par.size);

// ٦) و D.update بيبطل برضه
D.update('parties', 'CL-PROD', { name: 'اسم متغيّر' }, 'test');
const nm = (K.computeAll().maps.par.get('CL-PROD') || {}).name;
H.ok(nm === 'اسم متغيّر', 'D.update بيبطل الكاش — الاسم الجديد ظاهر', nm);

// ٧) الفلتر شغال: صف is_test=1 مش بيظهر للقراءة العادية (زي برود بالحرف)
D.insert('parties', { code: 'CL-TESTONLY', type: 'عميل مباشر', name: 'عميل تيست', status: 'نشط', approval: 'معتمد', is_test: 1 }, 'test');
D.bump();
H.ok(K.computeAll().maps.par.has('CL-TESTONLY') === false, 'الفلتر شغال: صف is_test=1 مش بيوصل للقراءة العادية', K.computeAll().maps.par.size);
H.ok(K.computeAll().maps.par.has('CL-PROD') === true, 'والصف الحقيقي (is_test=0) ظاهر', 'CL-PROD');

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
