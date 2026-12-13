<?php
/**
 * Diziel — حالة الطقس للصفحة العامة (diziel.app)
 * GET /weather.php  →  JSON مختصر لمدن التشغيل، مخزّن ٣٠ دقيقة على السيرفر.
 * المفتاح: ops-data/weather-key.txt (يبقى بعد أي نشر) أو متغير البيئة DZ_VC_KEY.
 * لا يُعاد المفتاح ولا رسائل المزوّد إلى المتصفح.
 */
declare(strict_types=1);

const WX_TTL     = 1800;
const WX_TIMEOUT = 6;
const WX_CITIES  = [
    ['id' => 'cairo',    'ar' => 'القاهرة',    'en' => 'Cairo',      'lat' => 30.06, 'lon' => 31.25],
    ['id' => 'alex',     'ar' => 'الإسكندرية', 'en' => 'Alexandria', 'lat' => 31.20, 'lon' => 29.92],
    ['id' => 'mansoura', 'ar' => 'المنصورة',   'en' => 'Mansoura',   'lat' => 31.04, 'lon' => 31.38],
    ['id' => 'assiut',   'ar' => 'أسيوط',      'en' => 'Assiut',     'lat' => 27.18, 'lon' => 31.18],
];

/* ---------- مجلد البيانات الدائم (يبقى بعد أي نشر) ---------- */
function wx_data_dir(): ?string
{
    $cands = [];
    $env = getenv('DZ_WX_DATA_DIR');
    if ($env) { $cands[] = rtrim($env, '/'); }
    $doc = isset($_SERVER['DOCUMENT_ROOT']) ? rtrim((string) $_SERVER['DOCUMENT_ROOT'], '/') : '';
    if ($doc !== '') {
        $cands[] = dirname(dirname($doc)) . '/dashboard.diziel.app/ops-data';
    }
    $home = getenv('HOME');
    if ($home) { $cands[] = rtrim($home, '/') . '/domains/dashboard.diziel.app/ops-data'; }
    $cands[] = dirname(__DIR__) . '/ops-data';
    foreach ($cands as $d) { if (is_dir($d) && is_writable($d)) { return $d; } }
    foreach ($cands as $d) { if (is_dir($d)) { return $d; } }
    return null;
}

function wx_key(?string $dir): ?string
{
    $env = getenv('DZ_VC_KEY');
    if ($env !== false && strlen(trim($env)) > 10) { return trim($env); }
    if ($dir) {
        $f = $dir . '/weather-key.txt';
        if (is_readable($f)) {
            $k = trim((string) @file_get_contents($f));
            if (strlen($k) > 10) { return $k; }
        }
    }
    return null;
}

/* ---------- كاش ---------- */
function wx_read_cache(?string $file): ?array
{
    if (!$file || !is_readable($file)) { return null; }
    $raw = @file_get_contents($file);
    if ($raw === false || $raw === '') { return null; }
    $j = json_decode($raw, true);
    if (!is_array($j) || empty($j['cities']) || !is_array($j['cities'])) { return null; }
    return $j;
}

function wx_write_cache(?string $file, array $data): void
{
    if (!$file) { return; }
    @file_put_contents($file, json_encode($data, JSON_UNESCAPED_UNICODE), LOCK_EX);
}

/* ---------- المزوّد ---------- */
function wx_http(string $url): ?string
{
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => WX_TIMEOUT,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_USERAGENT      => 'DizielWeather/1.0',
        ]);
        $r    = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return ($r !== false && $code === 200) ? (string) $r : null;
    }
    $ctx = stream_context_create(['http' => [
        'timeout'       => WX_TIMEOUT,
        'user_agent'    => 'DizielWeather/1.0',
        'ignore_errors' => true,
    ]]);
    $r = @file_get_contents($url, false, $ctx);
    return $r === false ? null : (string) $r;
}

function wx_look(string $icon): array
{
    $i = strtolower($icon);
    if (strpos($i, 'thunder') !== false) { return ['storm',  'عاصفة رعدية', 'Thunderstorm']; }
    if (strpos($i, 'rain') !== false || strpos($i, 'showers') !== false) { return ['rain', 'مطر', 'Rain']; }
    if (strpos($i, 'snow') !== false)   { return ['snow',   'ثلج',         'Snow']; }
    if (strpos($i, 'fog') !== false)    { return ['fog',    'شبورة',       'Fog']; }
    if (strpos($i, 'wind') !== false)   { return ['wind',   'رياح',        'Windy']; }
    if (strpos($i, 'partly') !== false) { return ['partly', 'غائم جزئياً', 'Partly cloudy']; }
    if (strpos($i, 'cloud') !== false || strpos($i, 'overcast') !== false) { return ['cloud', 'غائم', 'Cloudy']; }
    return ['sun', 'صافي', 'Clear'];
}

function wx_fetch_city(array $city, string $key): ?array
{
    $url = 'https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/'
         . $city['lat'] . ',' . $city['lon']
         . '?unitGroup=metric&include=current&elements=temp,icon&key=' . urlencode($key);
    $raw = wx_http($url);
    if ($raw === null) { return null; }
    $j = json_decode($raw, true);
    if (!is_array($j) || empty($j['currentConditions'])) { return null; }
    $cur  = $j['currentConditions'];
    $temp = isset($cur['temp']) ? (int) round((float) $cur['temp']) : null;
    if ($temp === null) { return null; }
    $look = wx_look((string) ($cur['icon'] ?? ''));
    return [
        'id' => $city['id'],
        'n'  => ['ar' => $city['ar'], 'en' => $city['en']],
        't'  => $temp,
        'i'  => $look[0],
        'c'  => ['ar' => $look[1], 'en' => $look[2]],
    ];
}

function wx_refresh(string $key, ?array $cache): ?array
{
    $old    = ($cache && !empty($cache['cities'])) ? $cache['cities'] : [];
    $cities = [];
    $fails  = 0;
    foreach (WX_CITIES as $city) {
        $row = wx_fetch_city($city, $key);
        if ($row !== null) {
            $cities[] = $row;
            $fails = 0;
            continue;
        }
        $fails++;
        if (isset($old[$city['id']])) { $cities[] = $old[$city['id']]; }
        if ($fails >= 3) { break; }
    }
    if (!$cities) { return null; }
    $out = ['at' => time(), 'cities' => []];
    foreach ($cities as $c) { $out['cities'][$c['id']] = $c; }
    return $out;
}

/* ---------- رد ---------- */
function wx_out(array $data, bool $stale): void
{
    $list = array_values($data['cities']);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: public, max-age=300');
    header('X-Content-Type-Options: nosniff');
    header('X-Robots-Tag: noindex');
    echo json_encode([
        'ok'      => true,
        'updated' => (int) ($data['at'] ?? time()),
        'stale'   => $stale,
        'cities'  => $list,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

function wx_fail(string $code): void
{
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['ok' => false, 'error' => $code]);
    exit;
}

/* ---------- تشغيل ---------- */
@set_time_limit(45);
$dir   = wx_data_dir();
$key   = wx_key($dir);
$file  = $dir ? $dir . '/weather-cache.json' : null;
$cache = wx_read_cache($file);

if ($cache && (time() - (int) ($cache['at'] ?? 0)) < WX_TTL) {
    wx_out($cache, false);
}
if ($key === null) {
    if ($cache) { wx_out($cache, true); }
    wx_fail('no_key');
}
$fresh = wx_refresh($key, $cache);
if ($fresh !== null) {
    wx_write_cache($file, $fresh);
    wx_out($fresh, false);
}
if ($cache) { wx_out($cache, true); }
wx_fail('upstream');
