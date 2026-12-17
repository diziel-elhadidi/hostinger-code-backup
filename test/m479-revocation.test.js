'use strict';
const t=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),vm=require('node:vm');
const root=process.env.DZ_READ_ONLY_APP;a.ok(root);
const read=(f)=>fs.readFileSync(p.join(root,f),'utf8');
const server=read('server.js'),del=read('account-delete.js');
// ---- admin users PUT: disabling must end sessions on that request, not only on explicit logout ----
const row=server.split('\n').find((l)=>l.includes("if (method === 'PUT' && p[1]) { const t") && l.includes('FROM users WHERE id=? AND role NOT IN'));
a.ok(row,'users PUT handler not found');
const expr=(row.match(/const disableRequested = [^;]+;/)||[])[0];a.ok(expr,'normalized disable flag missing');
t('the users handler derives a single disable flag from the request body',()=>{
  const run=(b)=>vm.runInNewContext('(()=>{'+expr+'return disableRequested;})()',{b});
  a.equal(run({active:0}),true);a.equal(run({active:false}),true);a.equal(run({active:1}),false);a.equal(run({active:'x'}),false);a.equal(run({name:'fixture'}),false);
});
t('the disable flag, not an exact zero, drives the session and token revocation',()=>{
  a.ok(/if \(disableRequested\) \{ require\('\.\/authtok'\)\.endSessions\(t\.id\);/.test(row),'endSessions not gated by disableRequested');
  a.ok(!/b\.active === 0/.test(row),'raw comparison still present');
  a.equal(row.match(/if \(disableRequested\) \{ require\('\.\/authtok'\)\.endSessions\(t\.id\); /g).length,1,'disable branch must revoke once');
  a.equal(row.match(/endSessions\(t\.id\)/g).length,2,'password reset keeps its own revocation');
});
// ---- account deletion: refresh tokens revoked inside the same transaction as the row removal ----
const from=del.indexOf("    const { revokeAll } = require('./authtok');");a.ok(from>=0,'revocation not injected');
const tx=del.lastIndexOf('D.tx(() => {',from);a.ok(tx>=0&&tx<from,'revocation outside the execution transaction');
const stop=del.indexOf('// (أ) صفوف بتتمسح بالكامل',from);a.ok(stop>from);
const block=del.slice(from,stop);
t('deletion revokes every valid linked account exactly once',()=>{
  const calls=[];vm.runInNewContext(block,{require:(n)=>{a.equal(n,'./authtok');return{revokeAll:(id)=>calls.push(id)};},c:{ids:[5,5,-1,'7',0,3.5,12,null]}});
  a.deepEqual(calls,[5,12]);
});
t('deletion of an account without a user row does not throw',()=>{const calls=[];vm.runInNewContext(block,{require:()=>({revokeAll:(id)=>calls.push(id)}),c:{ids:[]}});a.deepEqual(calls,[]);});
t('the row plan still removes sessions for every deleted account',()=>{a.ok(del.includes("['sessions', 'user_id', c.ids]"));});
