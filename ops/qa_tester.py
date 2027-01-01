#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ops/qa_tester.py — بند ٢٦٥: مختبر التطبيقات اليومي (٧:٠٠ صباحًا).

بيشمّ الخدمة الحية ويختبر المسارات الحرجة، وبيكتب تقرير JSON + سطر ملخص، ويرجع كود خروج ١ لو أي فحص فشل
(عشان الـcron يبان فاشل في hPanel). مفيش أي كتابة في قاعدة البيانات ومفيش أي بيانات تجريبية على الحي.

الجدولة (hPanel ← Cron Jobs، كل يوم ٧:٠٠ صباحًا بتوقيت القاهرة):
    0 7 * * * cd /home/u203575446/domains/test.diziel.app/nodejs && BASE_URL=https://test.diziel.app /usr/bin/python3 ops/qa_tester.py >> ~/private-backups-diziel/qa.log 2>&1
    (وعلى برود: نفس السطر مع dashboard.diziel.app وBASE_URL=https://dashboard.diziel.app وQA_AUTH_GATE=0)

التشغيل:
    BASE_URL=https://test.diziel.app python3 ops/qa_tester.py
    python3 ops/qa_tester.py --base https://dashboard.diziel.app --report-dir ops/qa-reports

فحوصات افتراضية (كلها GET وقراءة فقط):
    /api/health        → 200 و JSON فيه ok
    /                  → 200 (صفحة الهبوط)
    /staff/            → 200 أو 401/403 (بوابة الموظفين موجودة)
    /api/public        → 200
    /api/meta          → 401/403 (محمي — لازم يرفض من غير جلسة)
"""
import argparse
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

TIMEOUT = int(os.environ.get('QA_TIMEOUT', '20'))
CHECKS = [
    # (المسار، الحالات المقبولة، وصف)
    ('/api/health', {200}, 'صحة الخدمة'),
    ('/', {200, 301, 302}, 'صفحة الهبوط'),
    ('/staff/', {200, 301, 302, 401, 403}, 'بوابة الموظفين'),
    ('/api/public', {200}, 'بيانات الموقع العامة'),
    ('/api/meta', {401, 403}, 'الميتا محمية من غير جلسة'),
]


def fetch(base, path):
    url = base.rstrip('/') + path
    req = urllib.request.Request(url, method='GET', headers={'User-Agent': 'dz-qa-tester/1.0'})
    ctx = ssl.create_default_context()
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=ctx))   # مفيش بروكسي: الفحص على السيرفر نفسه
    started = time.time()
    try:
        with opener.open(req, timeout=TIMEOUT) as r:
            body = r.read(4096).decode('utf-8', 'replace')
            return r.status, body, round((time.time() - started) * 1000)
    except urllib.error.HTTPError as e:
        try:
            body = e.read(2048).decode('utf-8', 'replace')
        except Exception:
            body = ''
        return e.code, body, round((time.time() - started) * 1000)
    except Exception as e:  # noqa: BLE001 — أي فشل شبكة = فحص فاشل، مش انهيار
        return 0, str(e), round((time.time() - started) * 1000)


def run(base, report_dir):
    # بيئة التيست محمية بـBasic Auth، فالصفحات العامة بترجع 401 قبل أي حاجة — بنقبلها كدليل وجود،
    # إلا لو QA_AUTH_GATE=0 صريح (برود مثلاً) فبنطلب 200 فعلية.
    gate = os.environ.get('QA_AUTH_GATE')
    if gate is None:
        gate = '1' if 'test.' in base else '0'
    results = []
    for path, ok_codes, label in CHECKS:
        if gate == '1' and path in ('/', '/api/public'):
            ok_codes = set(ok_codes) | {401, 403}
        status, body, ms = fetch(base, path)
        ok = status in ok_codes
        extra = ''
        if path == '/api/health' and ok:
            try:
                j = json.loads(body)
                ok = bool(j.get('ok', True))
                extra = 'ok=' + str(j.get('ok'))
            except Exception:
                ok = False
                extra = 'رد مش JSON'
        results.append({'path': path, 'label': label, 'status': status, 'ok': ok,
                        'ms': ms, 'accepted': sorted(ok_codes), 'note': extra})
    passed = sum(1 for r in results if r['ok'])
    report = {
        'at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'base': base,
        'total': len(results),
        'passed': passed,
        'failed': len(results) - passed,
        'results': results,
    }
    if report_dir:
        os.makedirs(report_dir, exist_ok=True)
        name = 'qa-' + report['at'][:10] + '.json'
        with open(os.path.join(report_dir, name), 'w', encoding='utf-8') as f:
            json.dump(report, f, ensure_ascii=False, indent=1)
        report['report_file'] = os.path.join(report_dir, name)
    return report


def main(argv=None):
    ap = argparse.ArgumentParser(description='مختبر التطبيقات اليومي (بند ٢٦٥)')
    ap.add_argument('--base', default=os.environ.get('BASE_URL', 'https://test.diziel.app'))
    ap.add_argument('--report-dir', default=os.environ.get('QA_REPORT_DIR', os.path.join(os.path.dirname(__file__), 'qa-reports')))
    ap.add_argument('--json', action='store_true', help='اطبع التقرير كامل')
    a = ap.parse_args(argv)
    rep = run(a.base, a.report_dir)
    if a.json:
        print(json.dumps(rep, ensure_ascii=False, indent=1))
    else:
        print('QA %s — %d/%d ناجح على %s' % (rep['at'], rep['passed'], rep['total'], rep['base']))
        for r in rep['results']:
            print('  %s %-16s %s (HTTP %s, %sms)%s' % ('✔' if r['ok'] else '✘', r['path'], r['label'], r['status'], r['ms'], (' — ' + r['note']) if r['note'] else ''))
        if rep.get('report_file'):
            print('التقرير: ' + rep['report_file'])
    return 0 if rep['failed'] == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
