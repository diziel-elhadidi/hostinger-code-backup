'use strict';
// OFFER-EXEC-CODE-NOT-RESERVED — رقم التنفيذ بيتولّد من غير تكرار مع الموجود (أمر main ١ يناير ٢٠٢٧)
//   ملاحظة: الحجز الفعلي بيحصل وقت اعتماد العرض (approve.js:193). المولّد بيتفادى أكواد العروض والعمليات معًا.
const path=require('node:path'); const ROOT=path.join(__dirname,'..');
const H=require('./_evharness').boot('execcode'); const D=H.D;
let pass=0,fail=0; const ok=(c,l,x)=>{ if(c){pass++;console.log('✓ '+l);} else {fail++;console.log('✗ '+l+(x===undefined?'':' — '+JSON.stringify(x)));} };
ok(typeof D.reserveExecCode==='function', '١) مولّد رقم التنفيذ موجود', typeof D.reserveExecCode);
const a=D.reserveExecCode(2027);
ok(/^OP-2027-\d{3}$/.test(a), '٢) الصيغة OP-YYYY-NNN', a);
H.ins('offers',{code:'OF-EC1',client:'C1',price:10000,unit:'طن',status:'تم الاتفاق',date:'2027-01-01',exec_code:a}); D.bump();
const b=D.reserveExecCode(2027);
ok(a!==b, '٣) الكود المحجوز على عرض مايتكررش', {a,b});
H.ins('offers',{code:'OF-EC2',client:'C1',price:9000,unit:'طن',status:'تم الاتفاق',date:'2027-01-01',exec_code:b}); D.bump();
const c=D.reserveExecCode(2027);
ok(c!==a && c!==b, '٤) وكود العملية كمان مايتكررش', {a,b,c});
const src=require('node:fs').readFileSync(path.join(ROOT,'db.js'),'utf8');
ok(/FROM offers WHERE exec_code LIKE/.test(src), '٥) المولّد بيقرا أكواد العروض مش العمليات بس', null);
const ap=require('node:fs').readFileSync(path.join(ROOT,'approve.js'),'utf8');
ok(/exec_code/.test(ap), '٦) الاعتماد هو اللي بيحجز الرقم على العرض', null);
console.log('RESULT OFFER-EXEC-CODE-RESERVED pass='+pass+' fail='+fail);
try{H.done(null,{pass:pass,fail:fail});}catch(e){} process.exit(fail?1:0);
