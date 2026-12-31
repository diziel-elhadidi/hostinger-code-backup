// تيست سلوكي لـ ui323 على القاعدة اللايف 6d69eb64b3 (+الباتش).
// بيشغّل homeQuickCalc على شيم وبيقيس: قبل الضغط مفيش سعر · بعد الضغط المدى من رد الـAPI · الفشل في سطر ظاهر.
const fs=require('fs');
const path=process.argv[2] || '/tmp/patched323_app.js';
const src=fs.readFileSync(path,'utf8');
const i=src.indexOf('function homeQuickCalc() {');
const j=src.indexOf('// ---------- صفحة حاسبة السعر /calculator (P1) ----------', i);
if(i<0||j<0){ console.log('FAIL — مش لاقي homeQuickCalc'); process.exit(1); }
const body=src.slice(i,j);
function h(tag,attrs,...kids){const a=attrs||{};const n={t:tag,a,k:kids.flat(9).filter(x=>x!=null&&x!==false)};
  n.addEventListener=()=>{};n.dispatchEvent=()=>{};n.replaceChildren=(...kk)=>{n.k=kk.flat(9).filter(x=>x!=null&&x!==false)};n.textContent='';
  if(tag==='input')n.value=String(a.value==null?'':a.value); if(tag==='select')n.value='0'; return n;}
const fmt=(n)=>Number(n||0).toLocaleString('en-US'); const pcMoney=(n)=>fmt(n);
const arDigits=(v)=>String(v==null?'':v).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const placeOpts=(ps)=>(ps||[]).map(p=>h('option',{value:p})); const pickPlace=(x)=>x; const siteNavTo=()=>{};
let quoteCalls=0, failNext=false;
const api=async(p,o)=>{ if(p==='pricing/quote'){ quoteCalls++; if(failNext) throw new Error('500'); const b=o.body;
  return {from:b.from,to:b.to,km:385,tons:30,tons_charged:30,low:14200,high:15600}; } };
const fetchStub=async()=>({json:async()=>({enabled:true,base_tons:30,places:['القاهرة','أسيوط'],asks:[{id:'truck',name:'نوع السيارة',ask:true,options:[{label:'تريلا'},{label:'قلاب'}]}]})});
const f=new Function('h','pcMoney','arDigits','placeOpts','pickPlace','siteNavTo','api','fetch', body+'\nreturn homeQuickCalc;');
const homeQuickCalc=f(h,pcMoney,arDigits,placeOpts,pickPlace,siteNavTo,api,fetchStub);
const find=(n,pred)=>{ if(!n||typeof n!=='object') return null; if(Array.isArray(n)){for(const c of n){const r=find(c,pred); if(r) return r;} return null;} if(pred(n)) return n; for(const c of n.k||[]){const r=find(c,pred); if(r) return r;} return null; };
const ser=(n)=>{ if(n==null||n===false) return ''; if(Array.isArray(n)) return n.map(ser).join(''); if(typeof n!=='object') return String(n);
  if(['input','br','img'].includes(n.t)) return ''; const at=Object.entries(n.a||{}).filter(([k])=>!k.startsWith('on')).map(([k,v])=>`${k}="${v}"`).join(' ');
  return `<${n.t}${at?' '+at:''}>${n.textContent||''}${n.k.map(ser).join('')}</${n.t}>`; };
(async()=>{
  let fails=0; const check=(n,c)=>{ if(!c){ fails++; console.log('FAIL:', n); } };
  const card=homeQuickCalc();
  const before=ser(card);
  check('قبل الضغط: مفيش سعر', !before.includes('ج.م'));
  check('قبل الضغط: فيه ٤ خانات', (before.match(/<label/g)||[]).length===4);
  check('قبل الضغط: فيه زرار', before.includes('اعرف السعر'));
  const btn=find(card,(n)=>n.t==='button');
  await btn.onclick();
  const after=ser(card);
  check('بعد الضغط: المدى من الـAPI', after.includes('من 14,200 إلى 15,600 ج.م'));
  check('بعد الضغط: المسافة والوزن', after.includes('385 كم') && after.includes('30 طن'));
  check('بعد الضغط: زرارين (اطلب/الحاسبة الكاملة)', after.includes('اطلب الرحلة') && after.includes('الحاسبة الكاملة'));
  check('بعد الضغط: مفيش سطر خطأ', !after.includes('تعذر الحساب'));
  check('الـAPI اتنادى مرة', quoteCalls===1);
  failNext=true; await btn.onclick();
  const errCard=ser(card);
  check('الفشل بيظهر في سطر ظاهر جوه الكارت', errCard.includes('تعذر الحساب الآن'));
  check('الفشل مسح النتيجة القديمة', !errCard.includes('14,200'));
  console.log('قبل: مفيش حاسبة في الهيرو (زرار «احسب السعر» بينقلك لـ/calculator)');
  console.log('بعد: كارت بأربع خانات · ضغطة → «من 14,200 إلى 15,600 ج.م» + «385 كم · 30 طن» · فشل → سطر أحمر جوه الكارت');
  console.log(fails===0 ? 'PASS — ١١ تأكيد' : 'FAILS='+fails);
  process.exit(fails===0?0:1);
})();
