'use strict';
// ============================================================================
// test/uj-pay07-3-provider-statement.test.js — بند UJ-PAY-07-3: «كشف حساب مزود الخدمة».
//
// نتيجة التحقق قبل البناء (٢٢ ديسمبر): البند **شغال فعلًا** على release —
//   server.js:2485 GET /api/statement/:party (مالية/سيلز/مراجع) بينادي compute.statement،
//   وcompute.js:656 بيبني الكشف لأي طرف بنوعه (عميل/مورد/مالك)، وشاشة #/statement في
//   public/app.js بتختار الطرف بالكود أو الاسم من كل الأطراف — فمزود الخدمة (مورد) داخل فيها.
// التيست ده بيثبت السلوك على بيانات حقيقية: مورد + عربية + نقلة مسلَّمة → كشف بسطور ورصيد.
//
//   node test/uj-pay07-3-provider-statement.test.js
// ============================================================================
const H = require('./_evharness').boot('ujpay073');
const { ins } = H;
let pass=0, fail=0;
const ok=(c,l,x)=>{ if(c){pass++;console.log('✓ '+l);} else {fail++;console.log('✗ '+l+(x!==undefined?' — '+JSON.stringify(x).slice(0,200):''));} };
const acc = H.user('accs','accountant'); const ck = H.sess(acc);
ins('parties',{code:'SUP-7',name:'مزود خدمة',type:'مورد',status:'نشط',phone:'01000007007',approval:'معتمد'});
ins('trucks',{code:'T-7',head_plate:'SV-7777',type:'تريلا',status:'متاحة',supplier:'SUP-7',approval:'معتمد'});
ins('offers',{code:'ORD-7',client:'SUP-7',from_place:'القاهرة',to_place:'أسيوط',date:'2026-12-08',tons:20,status:'تم الاتفاق',approval:'معتمد'});
ins('operations',{code:'OP-7',offer:'ORD-7',supplier:'SUP-7',truck:'T-7',status:'تم التسليم',delivery_date:'2026-12-11',start_date:'2026-12-08',s_rate:900,qty:20,s_qty:20,qty_plan:20,s_cur:'EGP'});
(async()=>{
  const r = await H.call('GET','/api/statement/SUP-7',{cookie:ck});
  ok(r.status===200,'كشف مزود الخدمة بيرد 200', r.status+' '+(r.body||'').slice(0,150));
  const j=r.json||{};
  ok(!!j.party,'الكشف فيه بيانات الطرف', Object.keys(j));
  ok(Array.isArray(j.lines)&&j.lines.length>0,'الكشف فيه سطور', (j.lines||[]).length);
  ok(String((j.party||{}).type||'').includes('مورد'),'نوع الطرف مورد', (j.party||{}).type);
  const line = (j.lines||[]).find((l) => l.operation === 'OP-7') || {};
  ok(!!line.operation, 'سطر النقلة OP-7 موجود في كشف المزود', (j.lines||[]).map((l)=>l.operation).slice(0,5));
  ok(line.total === 18000 || line.invoice === 18000 || line.due === 18000, 'قيمة النقلة ١٨٠٠٠ (٢٠ طن × ٩٠٠)', { total: line.total, invoice: line.invoice });
  ok(typeof (j.party||{}).balance !== 'undefined', 'الكشف بيرجّع رصيد الطرف', (j.party||{}).balance);
  // الشاشة بتختار الطرف من كل الأطراف (فيها الموردين)
  const fs2 = require('node:fs'), path2 = require('node:path');
  const ui = fs2.readFileSync(path2.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/async function pageStatement\(main, code\)/.test(ui) && /load\('parties'\)/.test(ui), 'شاشة كشف الحساب بتقرا كل الأطراف', null);
  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-PAY-07-3: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail?1:0);
})();
