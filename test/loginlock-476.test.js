'use strict';
const path=require('path'),fs=require('fs');
const {DatabaseSync}=require('node:sqlite');
const CODE=process.env.DZ_CODE || path.join(__dirname,'..');
const LL=require(path.join(CODE,'loginlock.js'));
const aud=[];
function mkD(){
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, is_super INTEGER DEFAULT 0)');
  db.prepare('INSERT INTO users(id,username,is_super) VALUES(3,?,0)').run('elhadidi');
  db.prepare('INSERT INTO users(id,username,is_super) VALUES(346,?,0)').run('svc-ai-staff');
  db.prepare('INSERT INTO users(id,username,is_super) VALUES(7,?,0)').run('normal.user');
  return {db, audit:(...a)=>{aud.push(a);}};
}
const T0=Date.now();
let pass=0,fail=0;
function chk(name,cond,extra){ if(cond){pass++;console.log('OK   '+name);} else {fail++;console.log('FAIL '+name+'  '+(extra||''));} }

// ===== 1) حساب عادي: 5 فشل من IP واحد = قفل =====
{ const D=mkD(); const ip='1.2.3.4', u='u7'; let r;
  for(let i=0;i<5;i++) r=LL.noteFailAccount(D,u,ip,T0+i*1000);
  const blk=LL.passwordBlocked(D,u,ip,{});
  chk('1. 5 فشل على حساب عادي = قفل', blk.blocked===true && blk.reason==='account_lock', JSON.stringify(blk));
  chk('1b. القفل بيرجّع ثواني > 0', blk.seconds>0, 'seconds='+blk.seconds);
  chk('1c. إنذار اتدقّق', r.alert===true, JSON.stringify(r));
}
// ===== 2) المالك: نفس الـ5، مفيش قفل، بس متسجل =====
{ const D=mkD(); const ip='1.2.3.4', u='u3'; const before=aud.length; let r;
  for(let i=0;i<5;i++) r=LL.noteFailAccount(D,u,ip,T0+i*1000);
  const blk=LL.passwordBlocked(D,u,ip,{});
  chk('2. المالك مش متقفل', blk.blocked===false && blk.reason==='owner_exempt', JSON.stringify(blk));
  chk('2b. المالك مسجّل وإنذار', r.alert===true, 'alert='+r.alert);
  const pol=LL.policyFor(D,u); chk('2c. policyFor يقول مالك', pol.owner===true, JSON.stringify(pol));
}
// ===== 3) حساب خدمة: فشل كل نص ساعة × 10 = مفيش قفل =====
{ const D=mkD(); const ip='196.154.24.142', u='u346'; let anyBlocked=false, maxF=0;
  for(let i=0;i<10;i++){ const t=T0+i*30*60*1000; LL.noteFailAccount(D,u,ip,t); const b=LL.passwordBlocked(D,u,ip,{}); if(b.blocked) anyBlocked=true; maxF=Math.max(maxF,LL.accountLockedFor(D,u,t)); }
  chk('3. حساب الخدمة مش بيتقفل', anyBlocked===false && maxF===0, 'blocked='+anyBlocked+' lock='+maxF);
}
// ===== 4) بعد القفل: مسار كود الإيميل بيفك القفل =====
{ const D=mkD(); const ip='5.6.7.8', u='u7';
  for(let i=0;i<5;i++) LL.noteFailAccount(D,u,ip,T0+i*1000);
  const locked=LL.passwordBlocked(D,u,ip,{});
  // نفس اللي مسار كود الإيميل بيعمله بعد نجاح الكود
  LL.reset(D,ip,'normal.user'); LL.resetAccount(D,u);
  const after=LL.passwordBlocked(D,u,ip,{});
  chk('4. القفل كان شغال وبعد كود الإيميل اتفتح', locked.blocked===true && after.blocked===false, JSON.stringify({locked,after}));
}
// ===== 5) الجهاز المعتمد بيعدي القفل =====
{ const D=mkD(); const ip='9.9.9.9', u='u7';
  for(let i=0;i<5;i++) LL.noteFailAccount(D,u,ip,T0+i*1000);
  const b=LL.passwordBlocked(D,u,ip,{approvedDevice:true});
  chk('5. الجهاز المعتمد بيعمل bypass', b.blocked===false && b.reason==='approved_device', JSON.stringify(b));
}
// ===== 6) الحارس: بوابة واحدة بس في المسار (كلمة السر) =====
{ const s=fs.readFileSync(path.join(CODE,'server.js'),'utf8');
  const n=(s.match(/passwordBlocked\(/g)||[]).length;
  chk('6. passwordBlocked مستخدمة في مكان واحد (مسار كلمة السر)', n===1, 'count='+n);
}
console.log('\nRESULT '+(fail===0?'YES':'NO')+' pass='+pass+' fail='+fail);
console.log(fail===0?'OK 476 (login lockdown/partner-suspension guards) — كل الفحوصات نجحت':'');
process.exit(fail===0?0:1);
