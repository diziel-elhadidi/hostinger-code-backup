'use strict';
const t=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.DZ_AUTH_CANDIDATE||path.join(__dirname,'..');
const s=fs.readFileSync(path.join(root,'server.js'),'utf8'), ui=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
const i=s.indexOf("  if (p[0] === 'settings' && p[1] === 'gl-approve-limit'");const j=s.indexOf("  if (p[0] === 'settings' && method === 'PUT')",i);a.ok(i>=0&&j>i);
const block=s.slice(i,j);
async function handle({role='admin',owner=true,method='PUT',limit=6500,expected=5000,reauthenticated=true,current=5000}={}){
 let writes=[];let reauthCalls=0;
 const state={limit:current};
 const error=(status)=>(m)=>Object.assign(new Error(m),{status});
 const v={p:['settings','gl-approve-limit'],u:{role,username:'fixture-actor'},method,res:{},req:{},send:(_r,status,body)=>({status,body}),nf:error(404),bad:error(400),forbid:error(403),HttpErr:function(st,msg){return error(st)(msg);},ITG:(area)=>a.equal(area,'settings'),readBody:async()=>({limit,expected,account_password:'fixture-only'}),reauth:()=>{reauthCalls++;if(!reauthenticated)throw error(401)('reauth');},require:()=>({isOwner:()=>owner}),D:{getSettings:()=>({gl_approve_limit:state.limit}),tx:(fn,mode)=>{a.equal(mode,'immediate');return fn();},setSetting:(key,value,actor)=>{writes.push({key,value,actor});state.limit=value;}}};
 try{return {reply:await vm.runInNewContext('(async()=>{'+block+'})()',v),writes,reauthCalls};}catch(e){return {status:e.status,writes,reauthCalls};}
}
t('a read returns the stored ceiling and does not reauthenticate or write',async()=>{const r=await handle({method:'GET'});a.equal(r.reply.status,200);a.equal(r.reply.body.limit,5000);a.equal(r.writes.length,0);a.equal(r.reauthCalls,0);});
t('an admin who is not the owner may neither read nor edit the ceiling',async()=>{for(const method of ['GET','PUT']){const r=await handle({owner:false,method});a.equal(r.status,403);a.equal(r.writes.length,0);}});
t('an invalid, blank, nonpositive, or overprecise selection cannot persist',async()=>{for(const limit of [0,-2,' ',null,true,'Infinity',0.001]){const r=await handle({limit});a.equal(r.status,400);a.equal(r.writes.length,0);}});
t('the owner must reauthenticate before any change',async()=>{const r=await handle({reauthenticated:false});a.equal(r.status,401);a.equal(r.writes.length,0);});
t('a stale screen and a no-op do not record edits',async()=>{let r=await handle({current:5100});a.equal(r.status,409);a.equal(r.writes.length,0);r=await handle({limit:5000});a.equal(r.reply.body.changed,false);a.equal(r.writes.length,0);});
t('an approved positive value changes only the intended setting and records the actor',async()=>{const r=await handle({limit:6550.25});a.equal(r.reply.body.changed,true);a.deepEqual(r.writes,[{key:'gl_approve_limit',value:6550.25,actor:'fixture-actor'}]);});
t('the browser form belongs to the owner, reads the setting, and saves its own value separately',()=>{a.ok(ui.includes('if (isAdmin && S.meta.user.is_owner) main.appendChild(glApprovalLimitPanel());'));const a0=ui.indexOf('function glApprovalLimitPanel()'),a1=ui.indexOf('// النسخة الاحتياطية الإضافية',a0);const p=ui.slice(a0,a1);a.ok(p.includes("api('settings/gl-approve-limit')")&&p.includes("method: 'PUT'")&&p.includes('expected: observed')&&p.includes('account_password: pw'));});
