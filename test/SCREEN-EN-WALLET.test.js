'use strict';
// ============================================================================
// test/SCREEN-EN-WALLET.test.js — ١ يناير ٢٠٢٧
//   القاعدة: الشاشة لازم تتشغّل بالإنجليزي وتقرا اللي ظهر — مش وجود المفتاح في الكاتالوج.
//   شاشة المحفظة كانت بتطلع ٢٩ نص عربي في الواجهة الإنجليزية (كلها مش في القاموس)، والأرقام
//   كانت بتتعرض عربي-هندي حتى في الإنجليزي.
//   التشغيل: node test/SCREEN-EN-WALLET.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };
// HARNESS-DEP-GUARD (١ يناير ٢٠٢٧ — أمر main): لو اعتماد التيست مش موجود، التيست **يفشل برسالة
//   واضحة** بدل ما يكراش بـstack ويدّي «✓0 ✗0» اللي بيخفي التغطية. الكراش مش نتيجة.
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل `npm i ' + String(mod).replace(/^\.\.\//, '') + '` أو اتأكد إن node_modules موجودة. الفحص **ماتعملش**، وده فشل مش نجاح.');
    process.exit(1);
  }
}
const fs=require('fs'),vm=require('vm');const {JSDOM}=need('jsdom');
const SRC=fs.readFileSync('public/app.js','utf8');
const dom=new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>',{url:'https://test.diziel.app/'});
const document=dom.window.document, window=dom.window;
const EN={}; vm.runInNewContext(fs.readFileSync('public/i18n-en.js','utf8'),{window});
Object.assign(EN,window.I18N_EN||{});
const LANG={v:'en',lang:'en'};
// HARNESS-TR-NORMALIZE: التطبيق الحقيقي بيطبّع المسافات قبل البحث (str.replace(/\s+/g,' ').trim())
// — النسخة القديمة في الهارنس كانت بتدور بالمسافات الخام، فتفوّت مفاتيح موجودة.
const tr=(s)=>{const raw=String(s==null?'':s); const k=raw.replace(/\s+/g,' ').trim(); if(LANG.v==='en'&&EN[k]!=null) return String(EN[k]); return raw;};
const trf=(s,o)=>tr(s).replace(/\{(\w+)\}/g,(m,k)=>(o&&o[k]!=null?String(o[k]):m));
function h(tag,attrs,...kids){const el=document.createElement(tag);
 for(const [k,v] of Object.entries(attrs||{})){if(v===false||v==null)continue;
  if(k==='class')el.className=v; else if(k==='style')el.style.cssText=v; else if(k==='value')el.value=v;
  else if(k.startsWith('on'))el.addEventListener(k.slice(2),v); else el.setAttribute(k,v===true?'':v);}
 for(const kid of kids.flat(Infinity)){if(kid==null||kid===false)continue; el.append(kid&&kid.nodeType?kid:document.createTextNode(tr(kid)));}
 return el;}
function sliceFn(decl){const i=SRC.indexOf(decl); let d=0,j=i; for(;j<SRC.length;j++){const c=SRC[j]; if(c==='{')d++; else if(c==='}'){d--; if(!d){j++;break;}}} return SRC.slice(i,j);}
const W={available:4321.5,credit_limit:0,pending_topup:200,pending_refund:0,methods:['انستاباي','تحويل بنكي'],
 moves:[{kind:'شحن',amount:1000,direction:'in',at:'2026-12-30T10:00:00',op_code:'OP-1'}],topups:[{id:7,amount:200,status:'بانتظار التأكيد',method:'انستاباي',ref_no:'R1'}],refunds:[]};
let captured=null;
const flat=(x,out)=>{if(x==null||x===false)return out; if(Array.isArray(x)){x.forEach(y=>flat(y,out));return out;} if(x.nodeType){out.push(x);return out;} out.push(document.createTextNode(String(x))); return out;};
const sb={document,window,console,String,Number,Object,JSON,Math,Date,L10N:LANG,
 h,tr,trf,dzVal:(x)=>document.createTextNode(String(x==null?'':x)),curLabel:()=>'EGP',curOf:(c)=>String(c||'EGP'),
 api:async(u)=>/portal\/wallet$/.test(String(u))?W:{ok:true},toast:()=>{},dzSilent:()=>false,
 portalShell:(r,...nodes)=>{const d=document.createElement('div'); flat(nodes,[]).forEach(n=>d.append(n)); captured=d; return d;},
 PORTAL:{home:{settings:{}}},S:{meta:{user:{role:'client'}}}};
const fn=new Function(...Object.keys(sb),sliceFn('async function portalWallet() {')+'\nreturn portalWallet;')(...Object.keys(sb).map(k=>sb[k]));
const DATA_OK = ['انستاباي'];   // اسم وسيلة دفع جاي من السيرفر — بيانات مش نص واجهة
(async () => {
  LANG.v = 'en'; LANG.lang = 'en';
  const enNode = await fn() || captured;
  const en = String((enNode && enNode.textContent) || '');
  const arChunks = (en.match(/[\u0600-\u06FF]+/g) || []).filter((x) => DATA_OK.indexOf(x) < 0);
  t('١) شاشة المحفظة اترسمت بالإنجليزي', en.length > 100, en.slice(0, 100));
  t('٢) مفيش نص واجهة عربي في النسخة الإنجليزية', arChunks.length === 0, arChunks.slice(0, 10));
  t('٣) «محفظتي» بقت My wallet', /My wallet/.test(en), en.slice(0, 200));
  t('٤) «المتاح في المحفظة» إنجليزي', /Available in wallet/.test(en), en.slice(0, 200));
  t('٥) «الحد الائتماني» إنجليزي', /Credit limit/.test(en), en.slice(0, 200));
  t('٦) «شحن المحفظة» و«اطلب شحن» إنجليزي', /Top up the wallet|Wallet top-up/i.test(en) && /Request top-up/i.test(en), en.slice(0, 400));
  t('٧) «استرجاع من المحفظة» و«اطلب استرجاع» إنجليزي', /Refund from wallet/i.test(en) && /Request refund/i.test(en), en.slice(0, 500));
  t('٨) «حركة الحساب» بقت Account activity', /Account activity/.test(en), en.slice(0, 500));
  t('٩) «طلبات معلّقة» بقت Requests pending on the account', /Requests pending on the account/.test(en), en.slice(0, 500));
  t('١٠) نوع الحركة «استرجاع» بيتعرض Refund مش Restore', /Refund/.test(en) && !/Restore/.test(en), en.slice(0, 500));
  t('١١) الأرقام لاتينية في الواجهة الإنجليزية', /4,321/.test(en) && !/[٠-٩]/.test(en), en.slice(0, 300));

  // النسخة العربية: زي ما هي
  LANG.v = 'ar'; LANG.lang = 'ar'; captured = null;
  const arNode = await fn() || captured;
  const ar = String((arNode && arNode.textContent) || '');
  t('١٢) النسخة العربية لسه عربي', /محفظتي/.test(ar) && /الحد الائتماني/.test(ar), ar.slice(0, 200));
  // LATIN-DIGITS (قرار محمد ١ يناير ٢٠٢٧): القاعدة انعكست — الأرقام بقت **لاتينية في العربي كمان**.
  // كان الفحص بيثبت العكس (عربي-هندي في العربي)، فاتغيّر مع القرار: النص عربي والأرقام إنجليزي.
  t('١٣) الأرقام لاتينية في النسخة العربية (قرار محمد)', !/[٠-٩]/.test(ar) && /[0-9]/.test(ar), ar.slice(0, 200));

  console.log('\nSCREEN-EN-WALLET: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
