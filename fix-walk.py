import io,sys,shutil,time,hashlib,json,collections
TS=time.strftime('%Y%m%d-%H%M')
p='public/aihq.js'; s=io.open(p,encoding='utf-8').read()
def sub(s,o,n,tag):
    if s.count(o)!=1: sys.exit('STOP %s: %d' % (tag,s.count(o)))
    return s.replace(o,n,1)
s=sub(s,'    function walk(act, pts, speed) {','    function walk(act, pts, speed, aid) {','sig')
s=sub(s,"      if (desks[a.id]) desks[a.id].dataset.out = '1';","      if (desks[aid]) desks[aid].dataset.out = '1';",'ref')
s=sub(s,"      walk(act, out, CLIP ? 120 : 92).then(function () {","      walk(act, out, CLIP ? 120 : 92, a.id).then(function () {",'c1')
s=sub(s,"          walk(act, back, CLIP ? 120 : 92).then(function () {","          walk(act, back, CLIP ? 120 : 92, a.id).then(function () {",'c2')
shutil.copy2(p,p+'.bak-walk-'+TS); io.open(p,'w',encoding='utf-8').write(s)
print('walk fixed, backup public/aihq.js.bak-walk-'+TS)
mp='release-files.json'; m=json.load(open(mp),object_pairs_hook=collections.OrderedDict)
old=m['hashes'].get('public/aihq.js'); md5=hashlib.md5(open(p,'rb').read()).hexdigest()
m['hashes']['public/aihq.js']= md5 if len(old)==32 else md5[:8]
shutil.copy2(mp,mp+'.bak-walk-'+TS); json.dump(m,open(mp,'w'),ensure_ascii=False,separators=(',',':'))
print('manifest aihq.js',old,'->',m['hashes']['public/aihq.js'],'| tour',m['hashes'].get('public/tour.js'),'| voice',m['hashes'].get('public/assistant-voice.js'))
