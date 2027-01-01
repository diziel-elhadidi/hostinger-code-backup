'use strict';
// TRIP-AGREED-PRICE-NOT-COPIED-FROM-OFFER — النقلة بتاخد السعر المتفق عليه من العرض (أمر main ١ يناير ٢٠٢٧)
const path=require('node:path'); const ROOT=path.join(__dirname,'..');
let pass=0,fail=0; const ok=(c,l,x)=>{ if(c){pass++;console.log('✓ '+l);} else {fail++;console.log('✗ '+l+(x===undefined?'':' — '+JSON.stringify(x)));} };
const src=require('node:fs').readFileSync(path.join(ROOT,'server.js'),'utf8');
ok(/TRIP-AGREED-PRICE-NOT-COPIED-FROM-OFFER/.test(src), '١) الكود موجود ومعلَّم بالبند', null);
ok(/out\.agreed_price = full\.agreed_price = Number\(of_\.price\)/.test(src), '٢) النقلة بتاخد agreed_price من سعر العرض', null);
ok(/out\.price_source = full\.price_source = 'offer'/.test(src), '٣) المصدر متسجل على النقلة (price_source=offer)', null);
ok(src.indexOf('!(Number(full.c_rate) > 0) && !(Number(full.agreed_price) > 0)') >= 0, '٤) السعر المدخل بإيد المستخدم مايتلغيش', null);
ok(/of_\.status !== 'تم الاتفاق'/.test(src), '٥) النسخ بيحصل بس من عرض «تم الاتفاق»', null);
console.log('RESULT TRIP-PRICE-FROM-OFFER pass='+pass+' fail='+fail);
process.exit(fail?1:0);
