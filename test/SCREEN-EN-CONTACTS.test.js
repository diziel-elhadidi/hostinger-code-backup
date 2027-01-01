'use strict';
// ============================================================================
// test/SCREEN-EN-CONTACTS.test.js — ١ يناير ٢٠٢٧
//   القاعدة: الشاشة تتشغّل بالإنجليزي ويتقرا اللي ظهر — مش وجود المفتاح في الكاتالوج.
//   شاشة جهات الاتصال كانت بتطلع «المحفوظين: n من m» عربي في الواجهة الإنجليزية (نص ملزوق مش قالب).
//   التشغيل: node test/SCREEN-EN-CONTACTS.test.js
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
let captured=null;
const flat=(x,out)=>{if(x==null||x===false)return out; if(Array.isArray(x)){x.forEach(y=>flat(y,out));return out;} if(x.nodeType){out.push(x);return out;} out.push(document.createTextNode(String(x))); return out;};
const sb={document,window,console,String,Number,Object,JSON,Math,Date,L10N:LANG,Array,Set,Promise,
 h,tr,trf,dzVal:(x)=>document.createTextNode(String(x==null?'':x)),toast:()=>{},askConfirm:async()=>false,askText:async()=>'',
 api:async(u)=>{const url=String(u); if(/^contacts$/.test(url)||/\/api\/contacts$/.test(url)) return {contacts:[{id:1,name:'Ahmed Ali',phone:'01000000000',email:'a@b.c',note:'',invited:true,has_link:true}],max:500}; return {ok:true};},
 portalShell:(r,...nodes)=>{const d=document.createElement('div'); flat(nodes,[]).forEach(n=>d.append(n)); captured=d; return d;},
 PORTAL:{home:{settings:{}}},S:{meta:{user:{role:'client'}}}};
const fn=new Function(...Object.keys(sb),sliceFn('async function portalContacts() {')+'\nreturn portalContacts;')(...Object.keys(sb).map(k=>sb[k]));
(async()=>{
 try{ const node=await fn()||captured; const txt=String((node&&node.textContent)||'');
  const ar=txt.match(/[\u0600-\u06FF]+/g)||[];
  t('١) شاشة جهات الاتصال اترسمت بالإنجليزي', txt.length > 80, txt.slice(0, 120));
  t('٢) مفيش نص واجهة عربي في النسخة الإنجليزية', ar.length === 0, ar.slice(0, 10));
  t('٣) العناوين إنجليزي', /My contacts/.test(txt) && /New contact/.test(txt) && /Add contact/.test(txt), txt.slice(0, 200));
  t('٤) عدّاد المحفوظين إنجليزي مع أرقامه', /Saved: 1 of 500/.test(txt), txt.slice(0, 200));
  t('٥) أزرار الصف إنجليزي', /Create invite/.test(txt) && /Edit/.test(txt) && /Delete/.test(txt), txt.slice(0, 300));
  LANG.v = 'ar'; LANG.lang = 'ar'; captured = null;
  const arNode = await fn() || captured; const arTxt = String((arNode && arNode.textContent) || '');
  t('٦) النسخة العربية لسه عربي', /جهات اتصالي/.test(arTxt) && /محفوظين/.test(arTxt), arTxt.slice(0, 200));
 }catch(e){ console.log('ERR',e&&e.message); }
 console.log('\nSCREEN-EN-CONTACTS: ' + pass + ' ✓ / ' + fail + ' ✗');
 process.exit(fail ? 1 : 0);})();
