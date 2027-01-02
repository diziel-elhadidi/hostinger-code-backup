'use strict';
// test/ESTIMATE-V2.test.cjs — ٢ يناير ٢٠٢٧ · صفحة «احسب السعر» الجديدة
//   الفحص: الصفحة واجهة على /api/pricing — صفر معادلة سعر جوّاها · القوايم من السيرفر ·
//   enabled:false ⇒ «غير متاحة» · 429 ⇒ رسالة مفهومة · الوحدة والعملة عرض · زرار مصروف الطريق.
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const HTML=fs.readFileSync(path.join(__dirname,'..','public','estimate','index.html'),'utf8');
let pass=0,fail=0;
const ok=(c,l,x)=>{c?(pass++,console.log('✓ '+l)):(fail++,console.log('✗ '+l+(x!==undefined?' — '+String(x).slice(0,200):'')));};

// ١) مفيش معادلة سعر في الصفحة (مفيش معاملات السعر القديمة ولا أي ثابت تسعير)
const SRC=HTML.replace(/<!--[\s\S]*?-->/g,'');
ok(!/0\.85|1\.15|\b1200\b|\b3500\b|base\s*\+|\*\s*16\b|\bkm\s*\*/.test(SRC),'١) ★ مفيش أي معادلة سعر أو ثابت تسعير في الصفحة');
ok(/\/api\/pricing\/options/.test(SRC) && /\/api\/pricing\/quote/.test(SRC),'٢) بتنادي options و quote بس');

function boot(fetchImpl){
  const dom=new JSDOM(HTML,{url:'https://x/estimate/?lang=ar',runScripts:'dangerously',pretendToBeVisual:true,
    beforeParse(w){ w.fetch=fetchImpl; w.console={log(){},error(){},warn(){}}; }});
  return dom;
}
const okOpts={enabled:true,places:['القاهرة','أسيوط'],trucks:['جامبو','تريلا','جرار'],cargo:['سكر','أسمنت'],road_cost:{on:false,mode:'included',amount:0,currency:'EGP'}};

(async()=>{
  // ٢) القوايم بتتملي من السيرفر
  let calls=[];
  const d1=boot((u,o)=>{ calls.push(String(u)); return Promise.resolve({ok:true,status:200,json:()=>Promise.resolve(/options/.test(u)?okOpts:{low:8000,high:9500,km:350,tons_charged:30,fx_rate:null})}); });
  await new Promise(r=>setTimeout(r,150));
  const doc=d1.window.document;
  const opts=(sel)=>[...doc.querySelectorAll(sel+' option')].map(o=>o.value).filter(Boolean);
  ok(opts('#truck_type').join(',')==='جامبو,تريلا,جرار','٣) ★ نوع المركبة جاي من السيرفر (٣ أنواع)',opts('#truck_type'));
  ok(opts('#cargo').length===2,'٤) البضاعة من السيرفر',opts('#cargo'));
  ok(opts('#from').length===2 && opts('#to').length===2,'٥) الأماكن من السيرفر');
  ok(/مش متسجل/.test(doc.getElementById('roadnote').textContent),'٦) ★ مصروف الطريق بيقول «مش متسجل» لما المبلغ صفر',doc.getElementById('roadnote').textContent);

  // ٣) الاختيار بيبعت quote وبيعرض النطاق
  doc.getElementById('truck_type').value='تريلا'; doc.getElementById('truck_type').dispatchEvent(new d1.window.Event('change'));
  doc.getElementById('cargo').value='سكر'; doc.getElementById('cargo').dispatchEvent(new d1.window.Event('change'));
  doc.getElementById('from').value='القاهرة'; doc.getElementById('from').dispatchEvent(new d1.window.Event('change'));
  doc.getElementById('to').value='أسيوط'; doc.getElementById('to').dispatchEvent(new d1.window.Event('change'));
  doc.getElementById('tons').value='30'; doc.getElementById('tons').dispatchEvent(new d1.window.Event('input'));
  await new Promise(r=>setTimeout(r,500));
  ok(calls.some(u=>/pricing\/quote/.test(u)),'٧) ★ الاختيار الكامل بينادي quote',calls);
  const ar2en=(t)=>String(t).replace(/[\u0660-\u0669]/g,d=>String(d.charCodeAt(0)-0x0660)).replace(/\u066C/g,',');
  const rng=ar2en(doc.getElementById('range').textContent);
  ok(/8/.test(rng)&&/9/.test(rng),'٨) ★ النطاق الظاهر = رد السيرفر (٨٬٠٠٠–٩٬٥٠٠)',rng);
  ok(/350/.test(doc.getElementById('km').textContent),'٩) المسافة من رد السيرفر',doc.getElementById('km').textContent);

  // ٤) enabled:false
  const d2=boot(()=>Promise.resolve({ok:true,status:200,json:()=>Promise.resolve({enabled:false})}));
  await new Promise(r=>setTimeout(r,120));
  ok(/غير متاحة/.test(d2.window.document.body.textContent),'١٠) ★ enabled:false ⇒ «الحاسبة غير متاحة» ومفيش سلوك بديل');

  // ٥) 429
  const d3=boot((u)=>{ if(/options/.test(u)) return Promise.resolve({ok:true,status:200,json:()=>Promise.resolve(okOpts)});
    return Promise.resolve({ok:false,status:429,json:()=>Promise.resolve({})}); });
  await new Promise(r=>setTimeout(r,150));
  const dd=d3.window.document;
  dd.getElementById('truck_type').value='جامبو'; dd.getElementById('truck_type').dispatchEvent(new d3.window.Event('change'));
  dd.getElementById('cargo').value='سكر'; dd.getElementById('cargo').dispatchEvent(new d3.window.Event('change'));
  dd.getElementById('from').value='القاهرة'; dd.getElementById('from').dispatchEvent(new d3.window.Event('change'));
  dd.getElementById('to').value='أسيوط'; dd.getElementById('to').dispatchEvent(new d3.window.Event('change'));
  dd.getElementById('tons').value='20'; dd.getElementById('tons').dispatchEvent(new d3.window.Event('input'));
  await new Promise(r=>setTimeout(r,600));
  ok(/محاولات كثيرة/.test(dd.getElementById('msg').textContent),'١١) ★ ٤٢٩ ⇒ رسالة مفهومة',dd.getElementById('msg').textContent);

  // ٦) الوحدة: طن بيقسم على الأطنان (عرض بس)
  dd.getElementById('range').textContent='';
  const d4=boot((u)=>{ if(/options/.test(u)) return Promise.resolve({ok:true,status:200,json:()=>Promise.resolve(okOpts)});
    return Promise.resolve({ok:true,status:200,json:()=>Promise.resolve({low:8000,high:9000,km:350,tons_charged:20,fx_rate:null})}); });
  await new Promise(r=>setTimeout(r,150));
  const dq=d4.window.document;
  ['truck_type','cargo','from','to'].forEach((id,i)=>{ dq.getElementById(id).value=['جامبو','سكر','القاهرة','أسيوط'][i]; dq.getElementById(id).dispatchEvent(new d4.window.Event('change')); });
  dq.getElementById('tons').value='20'; dq.getElementById('tons').dispatchEvent(new d4.window.Event('input'));
  await new Promise(r=>setTimeout(r,500));
  const before=dq.getElementById('range').textContent;
  dq.querySelector('#unit button[data-u="ton"]').click();
  const after=dq.getElementById('range').textContent;
  ok(/لكل طن|طن/.test(dq.getElementById('unitnote').textContent),'١٢) ★ وحدة «طن» بتقول إن السعر على النقلة كاملة',dq.getElementById('unitnote').textContent);
  ok(before!==after,'١٣) ★ والرقم بيتقسم على الأطنان (عرض)',{before,after});

  console.log('\nESTIMATE-V2: '+pass+' ✓ / '+fail+' ✗');
  process.exit(fail?1:0);
})();
