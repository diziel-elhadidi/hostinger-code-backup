import io,sys,shutil,time,hashlib,json,collections
TS=time.strftime('%Y%m%d-%H%M')
def sub(s,o,n,tag):
    if s.count(o)!=1: sys.exit('STOP %s: %d' % (tag,s.count(o)))
    return s.replace(o,n,1)
p='public/app.js'; s=io.open(p,encoding='utf-8').read()
anchor="    if (key === 'leads' && inputs.reason && inputs.stage) { const upd = () => { const fw = inputs.reason.parentElement;"
ins="""    // dep: حقل يظهر ويختفي حسب قيمة حقل تاني (تقسيم الموردين م٢). مش بيغيّر أي كيان تاني
    for (const f of formFields) {
      if (!f.dep || !inputs[f.dep.k] || !inputs[f.k]) continue;
      const ctl = inputs[f.dep.k], fw = inputs[f.k].parentElement;
      if (!fw) continue;
      const depUpd = () => { const ok = f.dep.v.includes(ctl.value); fw.hidden = !ok; if (!ok) { try { inputs[f.k].value = ''; } catch (e) { } } };
      ctl.addEventListener('change', depUpd); setTimeout(depUpd, 0);
    }
"""
s=sub(s,anchor,ins+anchor,'dep')
shutil.copy2(p,p+'.bak-m2-'+TS); io.open(p,'w',encoding='utf-8').write(s)
print('public/app.js patched -> public/app.js.bak-m2-'+TS)
mp='release-files.json'; m=json.load(open(mp),object_pairs_hook=collections.OrderedDict)
old=m['hashes'].get('public/app.js'); md5=hashlib.md5(open(p,'rb').read()).hexdigest()
m['hashes']['public/app.js']= md5 if len(old)==32 else md5[:8]
shutil.copy2(mp,mp+'.bak-m2-'+TS); json.dump(m,open(mp,'w'),ensure_ascii=False,separators=(',',':'))
print('manifest app.js',old,'->',m['hashes']['public/app.js'])
