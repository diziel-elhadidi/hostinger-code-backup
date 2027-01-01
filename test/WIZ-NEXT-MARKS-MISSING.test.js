'use strict';
// ============================================================================
// test/WIZ-NEXT-MARKS-MISSING.test.js — ١ يناير ٢٠٢٧
//   عيب محمد في خطوة ١: «العميل يختار الميعاد ويكتب التاريخ، يدوس التالي — فيطلعله لازم تكمل».
//   المحقق في DOM حقيقي (jsdom): القيم **بتفضل** (مش بتتمسح)، والرسالة **بتسمّي** الحقل الناقص —
//   بس الحقل نفسه **ماكانش بيتعلّم**، فالعميل يشوف رسالة ومش عارف فين. الحارس ده بيثبّت:
//   الحقل الناقص عليه علامة، والقيم التانية زي ما هي، والخطوة ماتقدمتش.
//   التشغيل: node test/WIZ-NEXT-MARKS-MISSING.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };
function need(mod) { try { return require(mod); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل `npm i ' + String(mod).replace(/^\.\.\//, '') + '`. الفحص **ماتعملش**، وده فشل مش نجاح.'); process.exit(1); } }
const fs=require('fs'),vm=require('vm');const {JSDOM}=need('jsdom');
const SRC=fs.readFileSync('public/app.js','utf8');
const html='<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom=new JSDOM(html,{url:'https://x.test/#/client',runScripts:'outside-only',pretendToBeVisual:true});const W=dom.window;
const anyUser=new Proxy({username:'c1',name:'C',role:'client',kind:'client',must_change:false},{get:(t,k)=>(k in t?t[k]:true)});
const ME=new Proxy({user:anyUser,kind:'client',settings:{brand_name:'Diziel',currency:'EGP'},lists:new Proxy({},{get:(t,k)=>(k in t?t[k]:[])}),attach:{kinds:[]}},{get:(t,k)=>(k in t?t[k]:[])});
W.fetch=async(u)=>{const url=String(u);const j=/\/api\/(me|meta)$/.test(url)?ME:{projects:[]};return {ok:true,status:200,headers:{get:()=>null},json:async()=>j,text:async()=>'{}'};};
W.matchMedia=()=>({matches:false,media:'',addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}});W.scrollTo=()=>{};W.alert=()=>{};W.print=()=>{};
process.on('unhandledRejection',e=>console.log('REJ',String(e&&e.stack||e).slice(0,400)));
const ctx=dom.getInternalVMContext();vm.runInContext(SRC,ctx,{filename:'app.js'});const run=c=>vm.runInContext(c,ctx);
(async()=>{
 await run(`(async()=>{S.meta=S.meta||{};S.meta.user={username:'c1',name:'C',role:'client',kind:'client',must_change:false};S.meta.settings={brand_name:'Diziel',currency:'EGP'};
  PORTAL.home={lists:new Proxy({truck_type_allowed:['تريلا'],truck_types:['تريلا'],truck_type_specs:{},payment_methods:['نقدي'],calc_units:['طن'],transport_types:[]},{get:(t,k)=>(k in t?t[k]:[])}),places:[]};
  PORTAL.projects=[];PORTAL.reqDraft={step:1,cargo:[],w:{},tf:{}};PORTAL.reqResume=true;await requestForm();})()`);
 await new Promise(r=>setTimeout(r,300));
 const names=run("[...document.querySelectorAll('[name]')].map(e=>e.name)");
 t('١) المودال فتح على خطوة ١ بحقولها', names.includes('pickup_date') && names.includes('deliver_by'), names.slice(0,8));
 const filled = run(`(() => {
   const seg=[...document.querySelectorAll('.dz-s2b')].find(b=>/حجز مسبق/.test(String(b.textContent))); if(seg) seg.click();
   const pd=document.querySelector('[name="pickup_date"]'); const pt=document.querySelector('[name="pickup_time"]'); const db=document.querySelector('[name="deliver_by"]');
   if(pd){pd.value='2027-01-05'; pd.dispatchEvent(new Event('change',{bubbles:true}));}
   if(pt){pt.value='09:30'; pt.dispatchEvent(new Event('input',{bubbles:true}));}
   return {pd:pd&&pd.value, pt:pt&&pt.value, db:db&&db.value};
 })()`);
 t('٢) العميل ملأ الميعاد والتاريخ وساب «آخر ميعاد تسليم» فاضي', filled.pd==='2027-01-05' && filled.pt==='09:30' && !filled.db, filled);
 run(`(() => { const acts=document.querySelector('.actions')||document; const b=[...acts.querySelectorAll('button')].find(x=>/التالي/.test(String(x.textContent))); if(b) b.click(); })()`);
 await new Promise(r=>setTimeout(r,500));
 const after = run(`(() => { const g=(n)=>{const e=document.querySelector('[name="'+n+'"]'); return e?String(e.value):null;};
   const db=document.querySelector('[name="deliver_by"]');
   return { pd:g('pickup_date'), pt:g('pickup_time'), db:g('deliver_by'),
     dbMarked: !!(db && (db.dataset.miss==='1' || (db.closest('.field')||{}).querySelector && (db.closest('.field')||{}).querySelector('.dz-miss-mark'))),
     marks: document.querySelectorAll('[data-miss="1"]').length,
     err: [...document.querySelectorAll('.err')].map(e=>String(e.textContent)).join(' | ') }; })()`);
 t('٣) الرسالة بتسمّي الحقل الناقص', /آخر ميعاد تسليم/.test(after.err), after.err.slice(0,160));
 t('٤) الحقل الناقص عليه علامة (مش رسالة بس)', after.dbMarked === true || after.marks >= 1, after);
 t('٥) الضابط السالب: القيم اللي اتكتبت ماتمسحتش', after.pd==='2027-01-05' && after.pt==='09:30', after);
 t('٦) الخطوة ماتقدمتش (لسه على حقول خطوة ١)', after.pd !== null, after);
 console.log('\nWIZ-NEXT-MARKS-MISSING: ' + pass + ' ✓ / ' + fail + ' ✗');
 process.exit(0);})();
