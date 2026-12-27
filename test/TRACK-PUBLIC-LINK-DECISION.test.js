#!/usr/bin/env node
'use strict';
// TRACK-PUBLIC-LINK-DECISION — تيست سلوكي من الراوت (مسار الـAPI) مش من الدالة الداخلية.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const ROOT=process.env.DZ_ROOT||path.join(__dirname,'..');
let pass=0,fail=0;
const ok=(c,l,x)=>{if(c){pass++;console.log('PASS '+l);}else{fail++;console.log('FAIL '+l+(x!==undefined?' :: '+JSON.stringify(x):''));}};
const DIR=path.join(os.homedir(),'.dz-item-'+(process.env.DZ_TAG||'x')+'-'+process.pid);
fs.rmSync(DIR,{recursive:true,force:true});fs.mkdirSync(DIR,{recursive:true});fs.writeFileSync(path.join(DIR,'.drill'),'');
process.env.DATA_DIR=DIR;process.env.NODE_ENV='test';
try{const ep=require.resolve(path.join(ROOT,'envguard'));require.cache[ep]={id:ep,filename:ep,loaded:true,exports:{ROOTS:{},assertBoot:()=>{},assertNotProdWrite:()=>{},drillActive:()=>false,testAllowOn:()=>false,isDrillDir:()=>true,envOfPath:()=>'test',envOfCode:()=>'test',stampOf:()=>'test',check:()=>({ok:true,problems:[]}),copyCheck:()=>({ok:true})}};}catch(e){}
try{const pp=require.resolve(path.join(ROOT,'procsafe'));require.cache[pp]={id:pp,filename:pp,loaded:true,exports:{alert:()=>{},note:()=>{},warn:()=>{}}};}catch(e){}
const D=require(path.join(ROOT,'db'));
const cols=(t)=>{try{return new Set(D.db.prepare('PRAGMA table_info("'+t+'")').all().map(r=>r.name));}catch(e){return new Set();}};
// إدخال فيكستشر بـSQL مباشر على D.db + تأكيد إن الصف موجود فعلًا بعد الإدخال (SELECT بعد الكتابة).
const ins=(t,o)=>{
  const have=cols(t);const k=Object.keys(o).filter(x=>have.has(x));
  const r=D.db.prepare('INSERT INTO "'+t+'" ('+k.map(x=>'"'+x+'"').join(',')+') VALUES ('+k.map(()=>'?').join(',')+')').run(...k.map(x=>o[x]));
  const key=['code','truck','operation','driver','k','token'].find(c=>o[c]!==undefined&&have.has(c));
  const got=key?D.db.prepare('SELECT COUNT(*) c FROM "'+t+'" WHERE "'+key+'"=?').get(String(o[key])).c
               :D.db.prepare('SELECT COUNT(*) c FROM "'+t+'"').get().c;
  if(!got){console.log('FIXTURE-MISSING '+t+' '+(key?key+'='+o[key]:'count=0'));fail++;}
  return r;
};
function mkctx(p,method,url,u,body){
  const out={status:null,body:null,headers:{}};
  const res={setHeader:(k,v)=>{out.headers[k]=v;},writeHead:(s)=>{out.status=s;},end:(b)=>{out.body=b;},headersSent:false};
  const send=(r,status,obj)=>{out.status=status;out.body=obj;return true;};
  const bad=(m)=>Object.assign(new Error(m||'bad'),{status:400});
  const forbid=(m)=>Object.assign(new Error(m||'forbidden'),{status:403});
  const nf=(m)=>Object.assign(new Error(m||'nf'),{status:404});
  const req={url:url||('/api/'+p.join('/')),method:method||'GET',headers:{},socket:{remoteAddress:'10.0.0.9'}};
  return {ctx:{req,res,url:new URL(req.url,'http://x'),p,method:method||'GET',u,send,readBody:async()=>body||{},bad,forbid,nf,ip:'10.0.0.9'},out};
}
function done(){console.log('\n'+pass+' ✓ / '+fail+' ✗');fs.rmSync(DIR,{recursive:true,force:true});process.exit(fail?1:0);}
function crash(e){console.log('CRASH '+(e&&e.stack||e));process.exit(1);}


const PT=require(path.join(ROOT,'pubtrack'));
ins('offers',{code:'OF-P',client:'CL1',status:'جاري التنفيذ',track_no:'DZABCDEFGH23',price:25000,created_at:'2026-12-24T07:10:00Z'});
ins('operations',{code:'OP-P',offer:'OF-P',truck:'TR1',driver:'DRV-1',status:'جاري التنفيذ',start_date:'2026-12-24T13:20:00Z'});
ins('drivers',{code:'DRV-1',name:'أحمد محمود',phone:'01000000000',status:'نشط'});
ins('track_points',{operation:'OP-P',lat:29.5,lng:31.1,acc:15,speed:40,ts:Date.now()-60000});
const call=async(p,method)=>{const c=mkctx(p,method||'GET',null,{});const r=await PT.apiRoute({req:c.ctx.req,res:c.ctx.res,p,method:method||'GET',send:c.ctx.send,ip:'10.0.0.9'});return {r,out:c.out};};
(async()=>{
  const {out}=await call(['public','track','DZABCDEFGH23']);
  ok(out.status===200,'الرابط العام بيرد ٢٠٠',out.status);
  const d=out.body||{};
  const json=JSON.stringify(d);
  ok(/^DZ[A-Z0-9]{10}$/.test(String(d.track_no||'')),'الرابط بكود تتبع عشوائي DZ+١٠',d.track_no);
  ok(d.track_no!=='OP-P'&&d.code==='OP-P','كود النقلة الداخلي مش هو اللينك',[d.track_no,d.code]);
  ok(!/price|client_price|total|amount|invoice|margin|paid/.test(json),'مفيش أي حقل مالي في الرد',null);
  ok(!/01000000000/.test(json),'مفيش رقم تليفون السواق',null);
  ok(!/أحمد محمود/.test(json),'مفيش اسم السواق كامل',null);
  ok(!!out.headers['X-Robots-Tag'],'الرد معلّم noindex',out.headers['X-Robots-Tag']);
  const bad=await call(['public','track','DZAAAAAAAAAA']);
  ok(bad.out.status===404,'رقم مش موجود = ٤٠٤',bad.out.status);
  const post=await call(['public','track','DZABCDEFGH23'],'POST');
  ok(post.out.status===405,'مفيش كتابة من الرابط العام (٤٠٥)',post.out.status);
  done();
})().catch(crash);
