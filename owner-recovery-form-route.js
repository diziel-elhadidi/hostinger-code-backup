'use strict';
const { randomBytes } = require('node:crypto');
const { createOwnerRecovery } = require('./owner-recovery-form-core');

const BASE='/owner-recovery';
const COOKIE='dz_owner_recovery';
const cookie=(v,max)=>`${COOKIE}=${v}; Path=${BASE}; HttpOnly; Secure; SameSite=Strict; Max-Age=${max}`;

function makeOwnerRecoveryRoute({db, expectedOrigin, readBody, dependencies}) {
  if (!/^https:\/\/(dashboard|test)\.diziel\.app$/.test(expectedOrigin)) throw TypeError('Unrecognized recovery origin');
  db.exec('CREATE TABLE IF NOT EXISTS owner_recovery_window (singleton INTEGER PRIMARY KEY CHECK(singleton=1), expires_at INTEGER NOT NULL)');
  const windowRow=db.prepare('SELECT expires_at FROM owner_recovery_window WHERE singleton=1');
  const store=createOwnerRecovery(db,dependencies);
  function reply(res,status,body,headers={}) {
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers});
    res.end(JSON.stringify(body)); return true;
  }
  function page(res,opened) {
    const nonce=randomBytes(18).toString('base64');
    const html=`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>استرجاع حساب المالك | ديزل</title><style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;background:#edf5f6;font:16px/1.6 system-ui;color:#153138}main{max-width:480px;margin:32px auto;padding:24px;background:white;border-radius:14px;border:1px solid #a7c8cc}h1{font-size:23px;margin:0 0 12px}label,input{display:block;width:100%}label{margin-top:12px}input,button{font:inherit;border:1px solid #6d9095;border-radius:8px;padding:10px}button{margin-top:14px;background:#006e78;color:white}bdi{display:block;color:#00545e;letter-spacing:1px;font-size:1.35rem;user-select:all}@media(max-width:520px){main{margin:16px}}
</style><main><h1>استرجاع حساب المالك</h1><p id="instruction">${opened?'ابدأ طلبًا من الجهاز ده. رقم الطلب مش كلمة سر.':'نافذة الاسترجاع مقفولة دلوقتي.'}</p><bdi id="reference"></bdi><button type="button" id="start" hidden>ابدأ طلب الاسترجاع</button><button type="button" id="check" hidden>تحقق من تفعيل الطلب</button><form id="finish" hidden>
<label for="factor">الكود الحالي من تطبيق التوثيق</label><input id="factor" required type="text" inputmode="numeric" autocomplete="one-time-code" minLength="6" maxLength="6">
<label for="next">كلمة مرور جديدة (١٢ حرف على الأقل)</label><input id="next" required type="password" autocomplete="new-password" minLength="12" maxLength="256">
<label for="again">تأكيد كلمة المرور الجديدة</label><input id="again" required type="password" autocomplete="new-password" minLength="12" maxLength="256">
<p>بعد الحفظ، هتتسجل خروج من جلسات الحساب الحالية. سجّل الدخول تاني بكلمة المرور الجديدة وكود تطبيق التوثيق.</p>
<button type="submit" id="save">تعيين كلمة المرور</button></form><p role="status" id="result"></p></main><script nonce="${nonce}">
const by=(x)=>document.getElementById(x), say=(s)=>by('result').textContent=s;
async function call(p,method='GET',body){const r=await fetch('${BASE}/'+p,{method,cache:'no-store',headers:method==='POST'?{'Content-Type':'application/json'}:{},body:method==='POST'?JSON.stringify(body||{}):undefined});return await r.json();}
async function status(){const s=await call('status');by('start').hidden=s.state!=='none'||!s.open;by('check').hidden=s.state!=='pending';by('finish').hidden=s.state!=='ready';by('reference').textContent=s.state==='pending'?s.reference:'';
if(s.state==='pending')by('instruction').textContent='ابعث رقم الطلب فقط في محادثتك الموثوقة. لما نقول لك اتفعّل، اضغط تحقق من تفعيل الطلب.';
if(s.state==='ready')by('instruction').textContent='الطلب اتفعّل. ادخل الكود الحالي وكلمة جديدة تختارها بنفسك. ما تبعتش أي واحد منهم في رسالة.';
if(s.state==='closed')by('instruction').textContent='الطلب انتهى. لو لسه محتاج استرجاع، اتواصل من نفس محادثتك.';
}
by('start').onclick=async()=>{by('start').disabled=true;try{const x=await call('request','POST');if(!x.ok)say('الطلب غير متاح دلوقتي.');await status();}catch{say('حصل خطأ. جرّب تاني.');}finally{by('start').disabled=false;}};
by('check').onclick=()=>status().catch(()=>say('مش قادرين نراجع الطلب دلوقتي.'));
by('finish').onsubmit=async(e)=>{e.preventDefault();by('save').disabled=true;try{const digits=(s)=>s.replace(/[٠-٩۰-۹]/g,c=>String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(c)%10));const x=await call('complete','POST',{code:digits(by('factor').value),password:by('next').value,confirmation:by('again').value});by('factor').value='';
if(x.ok){by('finish').reset();by('finish').hidden=true;by('instruction').textContent='كلمة المرور اتغيّرت. ارجع لشاشة الدخول وسجّل بالجديدة.';say('');}
else say(x.message||((x.code==='PASSWORD_CONFIRMATION')?'تأكيد كلمة المرور مش مطابق.':'الاسترجاع ما اتأكدش. راجع وقت الكود وحالة الطلب.'));}catch{say('لم يتأكد حفظ كلمة المرور. جرّب تسجيل الدخول لو كنت أرسلتها بالفعل.');}finally{by('save').disabled=false;}};
status().catch(()=>say('مش قادرين نراجع الطلب دلوقتي.'));
</script></html>`;
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`});
    res.end(html); return true;
  }
  return async (req,res)=>{
    const path=String(req.url||'').split('?')[0].replace(/\/$/,'');
    if (!['','/status','/request','/complete'].some((suffix)=>path===BASE+suffix)) return false;
    if (String(req.headers.host||'').toLowerCase()!==new URL(expectedOrigin).host) return reply(res,404,{error:'Not found'});
    const browser=(String(req.headers.cookie||'').match(/(?:^|;\s*)dz_owner_recovery=([A-Za-z0-9_-]{43})(?:;|$)/)||[])[1];
    try {
      const open=Number(windowRow.get()?.expires_at||0)>Date.now();
      if (req.method==='GET'&&path===BASE) return page(res,open);
      if (req.method==='GET'&&path===BASE+'/status') return reply(res,200,{...store.status(browser),open});
      if (req.method!=='POST'||req.headers.origin!==expectedOrigin||String(req.headers['sec-fetch-site']||'')==='cross-site'||!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type']||''))) return reply(res,403,{error:'الطلب غير مسموح'});
      if(path===BASE+'/request'){
        if(!open) return reply(res,403,{ok:false,code:'CLOSED'});
        await readBody(req,512);
        const r=store.request(browser);
        if(!r.ok)return reply(res,429,r);
        return reply(res,200,{ok:true,reference:r.reference},r.cookie?{'Set-Cookie':cookie(r.cookie,1800)}:{});
      }
      if(path===BASE+'/complete'){
        const data=await readBody(req,4096);
        if(!data||typeof data.password!=='string'||data.password.length>256)return reply(res,400,{ok:false,code:'PASSWORD_POLICY'});
        const r=store.complete(browser,data);
        return reply(res,r.ok?200:400,r,r.ok?{'Set-Cookie':cookie('',0)}:{});
      }
      return reply(res,404,{error:'Not found'});
    } catch (_) {
      return reply(res,503,{ok:false,error:'الاسترجاع غير متاح دلوقتي.'});
    }
  };
}
module.exports={makeOwnerRecoveryRoute};
