# i18n-textcheck.py — مدقق نصوص: إملاء/اتجاه/خلط/عامية/قطع/ازدواج
import json,re,csv,collections
E=json.load(open('i18n/catalog.json',encoding='utf-8'))['entries']
AR=re.compile(r'[\u0600-\u06FF]'); LAT=re.compile(r'[A-Za-z]{3,}')
COL=('مش ','هت','اللي','عشان','كده','لسه','مفيش','بيت','دي ','ده ','علشان')
OKLAT={'PDF','SNT','API','ID','TOTP','QR','Gmail','WhatsApp','Excel','CSV','ZIP','JPEG','PNG','WebP','IP','LTR','RTL','Diziel','SMS','OTP','URL','USD','EGP','km','kg'}
rows=[];cnt=collections.Counter();n=0
for i,e in E.items():
    ar=(e.get('ar') or ''); en=(e.get('en') or '')
    if not ar and not en: continue
    n+=1; f=[]
    for tag,s in (('ar',ar),('en',en)):
        if not s: continue
        if re.search(r'\s{2,}',s): f.append('double_space')
        if re.search(r'\s[،.!؟:]',s): f.append('space_before_punct')
        if re.search(r'[،.؟!:][^\s\d]',s) and len(s)>3: f.append('missing_space_after_punct')
        if re.search(r'\b(\S+)\s+\1\b',s): f.append('repeated_word')
        t=s.strip()
        if t.endswith(('،','(','-','—','و','من','إلى','في')) : f.append('truncated')
        if tag=='ar':
            if LAT.search(t) and not all(w in OKLAT for w in LAT.findall(t)): f.append('mixed_ar_en')
            if any(c in t for c in COL): f.append('colloquial')
            if t.endswith('ه ') and len(t)>15: f.append('ta_marbuta')
        if tag=='en':
            if AR.search(t): f.append('en_has_arabic')
            if t[:1].islower(): f.append('en_lowercase_start')
    if f:
        for x in set(f): cnt[x]+=1
        rows.append((i,','.join(sorted(set(f))),ar[:90],en[:90]))
dup=collections.Counter()
for e in E.values():
    en=(e.get('en') or '').strip()
    if en: dup[en]+=1
same_en=sum(1 for k,v in dup.items() if v>1)
with open('/tmp/textcheck.csv','w',newline='',encoding='utf-8') as fh:
    w=csv.writer(fh); w.writerow(['id','flags','arabic','english']); w.writerows(rows)
print('checked',n)
print('with_issue',len(rows))
print('clean',n-len(rows))
print('same_english_for_multiple_keys',same_en)
print('top10',cnt.most_common(10))
