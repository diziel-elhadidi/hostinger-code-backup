import io,sys,shutil,time,hashlib,json,collections
TS=time.strftime('%Y%m%d-%H%M')
p='public/aihq.js'; s=io.open(p,encoding='utf-8').read()
def sub(s,o,n,tag):
    if s.count(o)!=1: sys.exit('STOP %s: %d' % (tag,s.count(o)))
    return s.replace(o,n,1)
s=sub(s,"""    ' .hq-kpis{display:none}',            /* على الموبايل: شرايط الشريط هي اللي فيها الأعداد */""",
"""    ' .hq-kpis{display:flex;flex-wrap:wrap;width:100%;margin-inline-start:0;order:2;margin-top:2px}', /* الموبايل: شريط الأعداد فوق قائمة المهام */""",'kpis-mobile')
s=sub(s,"""        el('div', 'hq-mark2', [n2(agents.length) + ' وكيل', el('br'), 'الدور الأرضي'])""",
"""        el('div', 'hq-mark2', [n2(agents.filter(function (x) { return x.has_pulse; }).length) + ' وكيل + ' + n2(agents.filter(function (x) { return !x.has_pulse; }).length) + ' مكاتب تعريفية', el('br'), 'الدور الأرضي'])""",'mark2')
shutil.copy2(p,p+'.bak-mobile-'+TS); io.open(p,'w',encoding='utf-8').write(s)
print('patched -> public/aihq.js.bak-mobile-'+TS)
mp='release-files.json'; m=json.load(open(mp),object_pairs_hook=collections.OrderedDict)
old=m['hashes'].get('public/aihq.js'); md5=hashlib.md5(open(p,'rb').read()).hexdigest()
m['hashes']['public/aihq.js']= md5 if len(old)==32 else md5[:8]
shutil.copy2(mp,mp+'.bak-mobile-'+TS); json.dump(m,open(mp,'w'),ensure_ascii=False,separators=(',',':'))
print('manifest aihq.js ->', m['hashes']['public/aihq.js'])
