'use strict';
// ============================================================================
// test/SCREEN-EN-HOME.test.js — ١ يناير ٢٠٢٧
//   القاعدة: الشاشة تتشغّل بالإنجليزي ويتقرا اللي ظهر. شاشة العميل الرئيسية كانت بتطلع
//   «رحلاتك على الخريطة» عربي وسط واجهة إنجليزية (نص مش في القاموس).
//   الهارنس بيشغّل الدالة الحقيقية portalHomeClient في DOM، وبيغطّي أي اعتماد خارجي بكائن آمن
//   (مش بيحقن قيم وهمية في الحساب) — القياس على النص المرسوم بس.
//   التشغيل: node test/SCREEN-EN-HOME.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };
function need(mod) { try { return require(mod); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل `npm i ' + String(mod).replace(/^\.\.\//, '') + '`. الفحص **ماتعملش**، وده فشل مش نجاح.'); process.exit(1); } }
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
const flat=(x,out)=>{if(x==null||x===false)return out; if(Array.isArray(x)){x.forEach(y=>flat(y,out));return out;} if(x.nodeType){out.push(x);return out;} out.push(document.createTextNode(String(x))); return out;};
let captured=null;
const HOME={account:{balance:0,credit_limit:0,credit_used:0},perms:{map:true,request:true,wallet:true,contacts:true},requests:[],shipments:[],summary:{},settings:{},lists:{},wallet:{available:true}};
// كائن «أي حاجة» بيتحوّل لنص فاضي وبيتنادى بأمان
const ANY=new Proxy(function(){}, {
  get:(t,k)=>{ if(k===Symbol.toPrimitive) return ()=>''; if(k===Symbol.iterator) return function*(){}; if(k==='then') return undefined; if(k==='length') return 0; return ANY; },
  apply:()=>ANY, construct:()=>ANY });
const base={document,window,console,String,Number,Object,JSON,Math,Date,L10N:LANG,Array,Set,Promise,Boolean,isNaN,parseInt,parseFloat,
 h,tr,trf,dzVal:(x)=>document.createTextNode(String(x==null?'':x)),toast:()=>{},askConfirm:async()=>false,askText:async()=>'',
 api:async()=>({}),fmtNum:(n)=>String(n),fmtDate:(d)=>String(d),curLabel:()=>'EGP',money:(n)=>String(n),
 portalShell:(r,...nodes)=>{const d=document.createElement('div'); flat(nodes,[]).forEach(n=>d.append(n)); captured=d; return d;},
 PORTAL:{home:HOME,reqType:'',reqKind:'',reqShown:false},S:{meta:{user:{role:'client'},settings:{}}}};
const sandbox=new Proxy(base,{has:()=>true,get:(t,k)=>{ if(k in t) return t[k]; if(k===Symbol.unscopables) return undefined; if(k===Symbol.toPrimitive) return ()=>''; return ANY; }, set:(t,k,v)=>{t[k]=v;return true;}});
const ctx=vm.createContext(sandbox);
vm.runInContext(sliceFn('function portalHomeClient() {'), ctx, {filename:'home.js'});
(async()=>{
 const render = async (lang) => { LANG.v = lang; LANG.lang = lang; captured = null; try { const n = await vm.runInContext('portalHomeClient()', ctx) || captured; return String((n && n.textContent) || ''); } catch (e) { return 'ERR:' + (e && e.message); } };
 const en = await render('en');
 const arChunks = (en.match(/[\u0600-\u06FF]+/g) || []);
 t('١) الشاشة اترسمت بالإنجليزي', en.length > 200 && en.indexOf('ERR:') !== 0, en.slice(0, 120));
 t('٢) مفيش نص واجهة عربي في النسخة الإنجليزية', arChunks.length === 0, arChunks.slice(0, 10));
 t('٣) «طلبات ومدفوعات» بقت Requests and payments', /Requests and payments/.test(en), en.slice(0, 200));
 t('٤) كروت النقل إنجليزي', /Local transport request/.test(en) && /International transport request/.test(en), en.slice(0, 400));
 t('٥) «رحلاتك على الخريطة» إنجليزي', /Your trips on the map/.test(en), en.slice(0, 300));
 t('٦) عدّادات الرحلات إنجليزي', /Total trips/.test(en) && /Running trips/.test(en) && /Completed trips/.test(en), en.slice(0, 300));
 const ar = await render('ar');
 t('٧) النسخة العربية لسه عربي', /طلبات ومدفوعات|رحلاتك على الخريطة/.test(ar), ar.slice(0, 200));
 console.log('\nSCREEN-EN-HOME: ' + pass + ' ✓ / ' + fail + ' ✗');
 process.exit(fail ? 1 : 0);})();
