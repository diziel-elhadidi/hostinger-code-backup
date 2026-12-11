import io,sys,shutil,time
TS=time.strftime('%Y%m%d-%H%M')
def sub(s,o,n,tag):
    if s.count(o)!=1: sys.exit('STOP %s: %d' % (tag,s.count(o)))
    return s.replace(o,n,1)

# ---------- meta.js ----------
p='meta.js'; s=io.open(p,encoding='utf-8').read()
s=sub(s,"  party_types: Object.keys(PARTY_TYPES),","  party_types: Object.keys(PARTY_TYPES),\n  supplier_classes: ['عام','فرد'],   // تقسيم الموردين (م٢): NULL = غير مصنّف",'fixed')
s=sub(s,"F('type','النوع','select',{opts:'party_types',req:true,imm:true,filter:'select'}), F('det_profile_c','بروفايل عطلة خاص بالعميل','text',{noform:true,nosheet:true}),",
"""F('type','النوع','select',{opts:'party_types',req:true,imm:true,filter:'select'}),
      F('supplier_class','تصنيف المورد','select',{opts:'supplier_classes',filter:'select',dep:{k:'type',v:['مورد']},hint:'«عام» = شركة نقل مرخّصة (سجل تجاري + رخصة نقل بري). «فرد» = مالك عربية بصفته الشخصية (رقم قومي). إجباري عند إنشاء مورد جديد.'}),
      F('transport_license','رخصة النقل البري','text',{group:'more',dep:{k:'supplier_class',v:['عام']}}),
      F('commercial_reg','السجل التجاري','text',{group:'more',dep:{k:'supplier_class',v:['عام']}}),
      F('det_profile_c','بروفايل عطلة خاص بالعميل','text',{noform:true,nosheet:true}),""",'fields')
shutil.copy2(p,p+'.bak-m2-'+TS); io.open(p,'w',encoding='utf-8').write(s)
print('meta.js patched -> meta.js.bak-m2-'+TS)

# ---------- server.js ----------
q='server.js'; t=io.open(q,encoding='utf-8').read()
old="""    if ('tax_class' in out && out.tax_class != null && !M.FIXED.tax_classes.includes(out.tax_class)) throw bad('نوع العميل لازم يكون شركة أو فرد أو مقاول');"""
new="""    if ('tax_class' in out && out.tax_class != null && !M.FIXED.tax_classes.includes(out.tax_class)) throw bad('نوع العميل لازم يكون شركة أو فرد أو مقاول');
    // تقسيم الموردين (م٢): التصنيف للموردين فقط، إجباري عند الإنشاء، وتغيير تصنيف مورد عليه حركات مالية للإدارة فقط
    if (String(full.type || '') !== 'مورد') { if (full.supplier_class != null || 'supplier_class' in out) { out.supplier_class = full.supplier_class = null; } }
    else {
      const cls = full.supplier_class == null ? '' : String(full.supplier_class).trim();
      if (cls && !M.FIXED.supplier_classes.includes(cls)) throw bad('تصنيف المورد لازم يكون «عام» أو «فرد»');
      if (!existing && !cls) throw bad('اختار تصنيف المورد: «عام» أو «فرد» — التصنيف إجباري عند إنشاء مورد جديد');
      if (existing && cls && existing.supplier_class && cls !== existing.supplier_class) {
        const moved = (comp.R.ledger || []).some(r => !r._void && r.party === existing.code) || (comp.R.operations || []).some(o => o.supplier === existing.code);
        if (moved && !['admin','executive'].includes(u.role)) throw forbid('تغيير تصنيف مورد عليه حركات مالية للإدارة فقط');
        const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.audit(u.username, 'supplier_class', 'parties', code, { from: existing.supplier_class, to: cls }); };
      }
    }"""
t=sub(t,old,new,'party-rule')
shutil.copy2(q,q+'.bak-m2-'+TS); io.open(q,'w',encoding='utf-8').write(t)
print('server.js patched -> server.js.bak-m2-'+TS)
