'use strict';
// PRICING-MARKET-PRESSURE-FACTOR — معامل ضغط السوق لكل نوع عربية (أمر main ١ يناير ٢٠٢٧)
const path=require('node:path'); const ROOT=path.join(__dirname,'..');
const H=require('./_evharness').boot('mkt');
let pass=0,fail=0; const ok=(c,l,x)=>{ if(c){pass++;console.log('✓ '+l);} else {fail++;console.log('✗ '+l+(x===undefined?'':' — '+JSON.stringify(x)));} };
const PR=require(path.join(ROOT,'pricing.js'));
const cfg0=PR.get?PR.get():PR.defaults();
const base={from:'القاهرة',to:'أسيوط',tons:20,km:400,truck_type:'تريلا'};
const a=PR.quote(cfg0,Object.assign({},base));
ok(!a.market_factor || a.market_factor===1, '١) من غير ضبط: مفيش معامل (×١)', a.market_factor);
const cfg1=Object.assign({},cfg0,{market_by_truck:{'تريلا':1.1}});
const b=PR.quote(cfg1,Object.assign({},base));
ok(b.price > a.price, '٢) نوع عليه معامل ١٫١ سعره أعلى', {a:a.price,b:b.price});
ok(Math.abs(b.price - Math.round(a.price*1.1*100)/100) < 1, '٣) الزيادة = المعامل بالظبط', {a:a.price,b:b.price});
ok(b.market_factor===1.1, '٤) المعامل ظاهر في النتيجة', b.market_factor);
const c=PR.quote(cfg1,Object.assign({},base,{truck_type:'جامبو'}));
ok(!c.market_factor || c.market_factor===1, '٥) نوع تاني من غير معامل مابيتأثرش', c.market_factor);
console.log('RESULT PRICING-MARKET-PER-TRUCK pass='+pass+' fail='+fail);
try{H.done(null,{pass:pass,fail:fail});}catch(e){} process.exit(fail?1:0);
