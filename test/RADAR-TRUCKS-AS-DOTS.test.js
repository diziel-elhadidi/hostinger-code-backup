#!/usr/bin/env node
'use strict';
// RADAR-TRUCKS-AS-DOTS — تيست سلوكي من الراوت (مسار الـAPI) مش من الدالة الداخلية.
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


const R=require(path.join(ROOT,'radar'));R.ensure();
const RC=require(path.join(ROOT,'public','radar-client.js'));
const geoPath=require.resolve(path.join(ROOT,'geo'));
require.cache[geoPath]={id:geoPath,filename:geoPath,loaded:true,exports:{roadKm:async()=>{throw new Error('engine down');}}};
ins('trucks',{code:'TR-N',head_plate:'شمال',type:'تريلا',tons:30,status:'متاحة',approval:'معتمد',is_test:0});
ins('trucks',{code:'TR-E',head_plate:'شرق',type:'تريلا',tons:30,status:'متاحة',approval:'معتمد',is_test:0});
ins('trucks',{code:'TR-NOPOS',head_plate:'بلا موقع',type:'تريلا',tons:30,status:'متاحة',approval:'معتمد',is_test:0});
ins('truck_positions',{truck:'TR-N',lat:30.1525,lng:31.23,acc:20,speed:0,ts:Date.now(),source:'driver_app'});
ins('truck_position_history',{truck:'TR-E',lat:30.04,lng:31.60,acc:20,speed:40,ts:Date.now()-300000,source:'driver_app'});
ins('truck_position_history',{truck:'TR-E',lat:30.04,lng:31.7366,acc:20,speed:40,ts:Date.now()-120000,source:'driver_app'});
ins('truck_positions',{truck:'TR-E',lat:30.04,lng:31.7366,acc:20,speed:0,ts:Date.now(),source:'driver_app'});
(async()=>{
  ok(typeof RC.dots==='function','موديول الرسم فيه دالة dots',typeof RC.dots);
  if(typeof RC.dots!=='function'){done();}
  const c=mkctx(['radar','client'],'GET','/api/radar/client?lat=30.04&lng=31.23&radius_km=250',{role:'client',party:'CL1'});
  await R.route(c.ctx).catch(crash);
  const body=c.out.body||{};
  const noRad=mkctx(['radar','client'],'GET','/api/radar/client?lat=30.04&lng=31.23',{role:'client',party:'CL1'});
  await R.route(noRad.ctx).catch(crash);
  ok(((noRad.out.body||{}).trucks||[]).length===3,'الراوت بيرجّع ٣ عربيات (واحدة منهم بلا موقع)',((noRad.out.body||{}).trucks||[]).length);
  const dots=RC.dots(body);
  ok(Array.isArray(dots)&&dots.length===2,'نقطة لكل عربية ليها موقع بس',Array.isArray(dots)?dots.length:dots);
  const n=dots.find(p=>p.truck==='TR-N'),e=dots.find(p=>p.truck==='TR-E');
  ok(!!n&&Math.abs(n.x-150)<1&&n.y<150,'الشمال فوق المركز (اتجاه العربية)',n&&[n.x,n.y]);
  ok(!!e&&e.x>150&&Math.abs(e.y-150)<2,'الشرق يمين المركز (من اتجاه آخر نقطتين)',e&&[e.x,e.y]);
  ok(!!n&&n.ring_km===25&&!!e&&e.ring_km===50,'كل نقطة على الدايره اللي بعدها (١٢.٥→٢٥ · ٤٨.٨→٥٠)',[n&&n.ring_km,e&&e.ring_km]);
  ok(!!e&&Math.abs(e.bearing_deg-90)<5,'اتجاه العربية متحسوب من السجل',e&&e.bearing_deg);
  ok(!!n&&Number.isFinite(n.x)&&Number.isFinite(n.y),'إحداثيات النقط أرقام',n&&[n.x,n.y]);
  done();
})().catch(crash);
