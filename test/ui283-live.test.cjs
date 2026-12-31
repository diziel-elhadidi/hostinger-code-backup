// تيست سلوكي لـ ui283 على القاعدة اللايف 6d69eb64b3 (+الباتش).
// بيقرا clientOffers من الملف ويشغّله على شيم، ويقيس: الترتيب · الشارات · الإجمالي.
const fs=require('fs');
const path=process.argv[2] || '/tmp/patched283_app.js';
const src=fs.readFileSync(path,'utf8');
const i=src.indexOf('function clientOffers(x) {');
const j=src.indexOf("// 2026-12-06 (تليجرام 67767629): صفحة «العروض الواردة»", i);
if (i<0||j<0) { console.log('FAIL — مش لاقي clientOffers'); process.exit(1); }
const hstart=src.indexOf('function arTrucks(n)');
const body=(hstart>0? src.slice(hstart,i):'') + src.slice(i,j);
function h(tag,attrs,...kids){const a=attrs||{};const n={t:tag,a,k:kids.flat(9).filter(x=>x!=null&&x!==false)};n.addEventListener=()=>{};n.replaceChildren=(...kk)=>{n.k=kk.flat(9)};n.textContent='';return n;}
const fmt=(n)=>Number(n||0).toLocaleString('en-US');
const pMoney=(n,c)=>fmt(n)+' ج.م';
const offersSorted=(l)=>l.slice().sort((a,b)=>(a.accepted?0:1)-(b.accepted?0:1)||(Number(a.price)||0)-(Number(b.price)||0));   // price_asc
const noop=()=>{}, api=async()=>({rows:[]});
const S={meta:{user:{}}};
const f=new Function('h','pMoney','offersSorted','fmtDate','fmtCairo','askConfirm','askText','toast','fail','api','portalRoute','dzSilent','tr','numVal','closeModal','modal','S', body+'\nreturn clientOffers;');
const clientOffers=f(h,pMoney,offersSorted,()=>'',()=>'',async()=>false,async()=>null,noop,(e)=>{throw e;},api,noop,()=>true,(x)=>x,Number,noop,noop,S);
const mk=(o)=>({currency:'EGP',market:{needed:2,chosen:0,waiting:0,withdrawn:[],offers:o}});
const three=[{id:'a',agent:'الصفا',price:18000,total:36000,count:2,trucks:3,can_choose:true},
             {id:'b',agent:'الشرق',price:19200,total:38400,count:2,trucks:1,can_choose:true},
             {id:'c',agent:'النيل',price:21500,total:43000,count:2,trucks:2,can_choose:true}];
const ser=(n)=>{ if(n==null||n===false) return ''; if(Array.isArray(n)) return n.map(ser).join(''); if(typeof n!=='object') return String(n);
  if(['input','br','img'].includes(n.t)) return ''; const at=Object.entries(n.a||{}).filter(([k])=>!k.startsWith('on')).map(([k,v])=>`${k}="${v}"`).join(' ');
  return `<${n.t}${at?' '+at:''}>${n.k.map(ser).join('')}</${n.t}>`; };
const html=ser(clientOffers(mk(three)));
const txt=html.replace(/<[^>]+>/g,' ');
let fails=0, total=0; const check=(n,c)=>{ total++; if(!c){ fails++; console.log('FAIL:', n); } };
const pos=[18000,19200,21500].map(p=>txt.indexOf(fmt(p)));
check('الترتيب تصاعدي في الـDOM', pos[0]<pos[1] && pos[1]<pos[2]);
check('شارة «الأرخص» مرة واحدة', (html.match(/الأرخص/g)||[]).length===1);
check('شارة «الأعلى سعراً» مرة واحدة', (html.match(/الأعلى سعراً/g)||[]).length===1);
check('الإجمالي ظاهر ٣ مرات', (html.match(/الإجمالي/g)||[]).length===3);
for (const v of ['36,000','38,400','43,000']) check('الإجمالي '+v+' موجود', txt.includes(v));
check('الإجمالي بصيغة عربية سليمة (شاحنتين)', (txt.match(/لـشاحنتين/g)||[]).length===3);
check('مفيش «2 شاحنة» في الكارت', !/2 شاحنة/.test(txt));
check('عدّ ٣ شاحنات سليم', (txt.match(/3 شاحنات/g)||[]).length===1);
const single=ser(clientOffers(mk([three[0]])));
check('عرض واحد: مفيش شارة أرخص', !/الأرخص/.test(single));
check('عرض واحد: الإجمالي ظاهر', /الإجمالي/.test(single) && single.includes('36,000'));
console.log('قبل: ترتيب السيرفر 21500 → 18000 → 19200 (بلا شارات وبلا إجمالي على الكارت)');
console.log('بعد: 18000 → 19200 → 21500 · شارة أرخص ×1 · أعلى سعراً ×1 · إجماليات 36,000 / 38,400 / 43,000');
console.log(fails===0 ? ('PASS — ' + total + ' تأكيد') : 'FAILS='+fails);
process.exit(fails===0?0:1);
