// تيست سلوكي: اختيارين منفصلين في نموذج عرض السعر (نوع البضاعة · نوع الشاحنة) على القاعدة اللايف 6d69eb64b3.
const fs=require('fs');
const path=process.argv[2] || '/tmp/patched_tax_app.js';
const src=fs.readFileSync(path,'utf8');
const a=src.indexOf('  const listSel = (k, list, o = {}) => {');
const b=src.indexOf('  const basisSel = h(', a);
if(a<0||b<0){ console.log('FAIL — مش لاقي listSel'); process.exit(1); }
const body=src.slice(a,b);
const q={info:{}}, state={dirty:false};
const ro=false; const dirtySet=()=>{ state.dirty=true; };
function h(tag,attrs,...kids){const A=attrs||{};const n={t:tag,a:A,k:kids.flat(9).filter(x=>x!=null&&x!==false)};
  if(tag==='select'){ n._v=null; Object.defineProperty(n,'value',{get(){ if(n._v!=null) return n._v; const sel=n.k.find(o=>o&&o.a&&o.a.selected); const f=n.k.find(o=>o&&o.t==='option'); return (sel||f||{a:{}}).a.value; }, set(v){ n._v=v; }}); }
  if(tag==='input') n.value = A.value==null?'':A.value;
  n.hidden=false; n.focus=()=>{}; return n; }
const f=new Function('q','ro','h','dirtySet', body.replace(/dirty = true;/g,'dirtySet();') + '\nreturn listSel;');
const listSel=f(q,ro,h,dirtySet);
const CARGO=['حديد','أسمنت','أغذية'];
const TRUCKS=['تريلا','قلاب','سطحة'];
let fails=0,total=0; const check=(n,c)=>{ total++; if(!c){ fails++; console.log('FAIL:', n); } };
// ١) اختيارين مستقلين بقوايم مختلفة
q.info={};
const cargo= listSel('cargo', CARGO, {label:'نوع البضاعة'});
const truck= listSel('truck_type', TRUCKS, {label:'نوع الشاحنة'});
const opts=(node)=>node.k[0].k.filter(o=>o.t==='option').map(o=>o.a.value);
check('قايمة البضاعة من cargo_types', JSON.stringify(opts(cargo).slice(1,-1))===JSON.stringify(CARGO));
check('قايمة الشاحنة من truck_types', JSON.stringify(opts(truck).slice(1,-1))===JSON.stringify(TRUCKS));
check('القايمتين مختلفتين', JSON.stringify(opts(cargo))!==JSON.stringify(opts(truck)));
check('فيه خيار «تاني» في الاتنين', opts(cargo).includes('__other') && opts(truck).includes('__other'));
// ٢) الاختيار مستقل: تغيير واحد مابيغيّرش التاني
const cargoSel=cargo.k[0], truckSel=truck.k[0];
cargoSel.value='أسمنت'; cargoSel.a.onchange();
truckSel.value='قلاب'; truckSel.a.onchange();
check('q.info.cargo = أسمنت', q.info.cargo==='أسمنت');
check('q.info.truck_type = قلاب', q.info.truck_type==='قلاب');
check('التغييرين في مفتاحين منفصلين', 'cargo' in q.info && 'truck_type' in q.info);
// ٣) قيمة قديمة نص حر: «تاني» مختارة والنص محفوظ وظاهر
q.info={ cargo:'حديد مسلح ١٢ مم' };
const legacy=listSel('cargo', CARGO, {label:'نوع البضاعة'});
const legacySel=legacy.k[0], legacyFree=legacy.k[1];
const otherOpt=legacySel.k.find(o=>o.a.value==='__other');
check('قيمة قديمة → خيار «تاني» مختار', !!otherOpt.a.selected);
check('قيمة قديمة → النص ظاهر في الحقل الحر', legacyFree.hidden===false && legacyFree.value==='حديد مسلح ١٢ مم');
check('قيمة قديمة → محفوظة زي ما هي', q.info.cargo==='حديد مسلح ١٢ مم');
// ٤) قيمة من القايمة: الحقل الحر مخفي والقيمة بتتحفظ
q.info={ cargo:'أسمنت' };
const fromList=listSel('cargo', CARGO, {label:'نوع البضاعة'});
check('قيمة من القايمة → الحقل الحر مخفي', fromList.k[1].hidden===true);
check('قيمة من القايمة → محفوظة', q.info.cargo==='أسمنت');
// ٥) «تاني» بيفتح النص الحر
q.info={}; const other=listSel('cargo', CARGO, {});
const os=other.k[0]; os.value='__other'; os.a.onchange();
check('«تاني» بيفتح الحقل الحر', other.k[1].hidden===false);
console.log('نوع البضاعة من cargo_types · نوع الشاحنة من truck_types · مفتاحين منفصلين · القديم النص الحر مقبول عبر «تاني»');
console.log(fails===0 ? ('PASS — '+total+' تأكيد') : 'FAILS='+fails);
process.exit(fails===0?0:1);
