import io, re, sys, shutil, time, hashlib, json, collections
p='public/aihq.js'
s=io.open(p, encoding='utf-8').read()
pat=re.compile(r"idle:\s*\{([^}]*?)label:\s*'([^']*)'")
ms=pat.findall(s)
if len(ms)!=1: sys.exit('STOP: idle blocks found=%d' % len(ms))
print('before label:', ms[0][1])
s2=pat.sub(lambda m: "idle: {%slabel: 'لا يوجد نبض'" % m.group(1), s, count=1)
bak=p+'.bak-nopulse-'+time.strftime('%Y%m%d-%H%M')
shutil.copy2(p,bak); io.open(p,'w',encoding='utf-8').write(s2)
print('backup:', bak)
# manifest hash
mp='release-files.json'
m=json.load(open(mp), object_pairs_hook=collections.OrderedDict)
old=m['hashes']['public/aihq.js']
md5=hashlib.md5(open(p,'rb').read()).hexdigest()
new=md5 if len(old)==32 else md5[:8]
m['hashes']['public/aihq.js']=new
shutil.copy2(mp, mp+'.bak-nopulse-'+time.strftime('%Y%m%d-%H%M'))
json.dump(m, open(mp,'w'), ensure_ascii=False, separators=(',',':'))
print('aihq hash', old, '->', new)
