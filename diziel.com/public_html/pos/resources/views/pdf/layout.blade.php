<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: DejaVu Sans, sans-serif; font-size: 11px; color: #1a1a1a; background: #fff; }

  .page { padding: 36px 40px; }

  /* ── Header ── */
  .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 28px; border-bottom: 2px solid #111; padding-bottom: 18px; }
  .company-name { font-size: 20px; font-weight: 700; letter-spacing: -0.5px; color: #111; }
  .company-sub  { font-size: 10px; color: #666; margin-top: 3px; }
  .doc-title    { text-align: right; }
  .doc-title h1 { font-size: 16px; font-weight: 700; color: #111; }
  .doc-title p  { font-size: 10px; color: #666; margin-top: 3px; }

  /* ── Meta row ── */
  .meta-row { display: flex; gap: 24px; margin-bottom: 22px; flex-wrap: wrap; }
  .meta-box { background: #f8f8f8; border: 1px solid #e5e5e5; border-radius: 6px; padding: 10px 14px; flex: 1; min-width: 120px; }
  .meta-box .label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.8px; color: #888; font-weight: 600; margin-bottom: 4px; }
  .meta-box .value { font-size: 13px; font-weight: 700; color: #111; }

  /* ── Table ── */
  table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
  thead tr { background: #111; color: #fff; }
  thead th { padding: 8px 10px; text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: 0.6px; font-weight: 600; }
  thead th.right { text-align: right; }
  tbody tr { border-bottom: 1px solid #f0f0f0; }
  tbody tr:nth-child(even) { background: #fafafa; }
  tbody td { padding: 7px 10px; font-size: 10px; color: #333; vertical-align: top; }
  tbody td.right { text-align: right; }
  tbody td.mono  { font-family: DejaVu Sans Mono, monospace; font-size: 9.5px; }
  tfoot tr { border-top: 2px solid #111; }
  tfoot td { padding: 8px 10px; font-size: 10px; font-weight: 700; }
  tfoot td.right { text-align: right; }

  /* ── Summary block ── */
  .summary { width: 240px; margin-left: auto; border: 1px solid #e5e5e5; border-radius: 6px; overflow: hidden; }
  .summary-row { display: flex; justify-content: space-between; padding: 7px 12px; border-bottom: 1px solid #f0f0f0; }
  .summary-row:last-child { border-bottom: none; background: #111; color: #fff; font-weight: 700; }
  .summary-row .s-label { font-size: 10px; color: inherit; }
  .summary-row .s-value { font-size: 10px; font-weight: 600; color: inherit; }

  /* ── Status badge ── */
  .badge { display: inline-block; padding: 2px 7px; border-radius: 10px; font-size: 9px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.4px; }
  .badge-paid      { background: #dcfce7; color: #166534; }
  .badge-refunded  { background: #fee2e2; color: #991b1b; }
  .badge-partial   { background: #fef9c3; color: #854d0e; }
  .badge-cancelled { background: #f3f4f6; color: #6b7280; }

  /* ── Footer ── */
  .footer { margin-top: 28px; border-top: 1px solid #e5e5e5; padding-top: 12px; display: flex; justify-content: space-between; align-items: center; }
  .footer p { font-size: 9px; color: #aaa; }
</style>
</head>
<body>
<div class="page">
  @yield('content')
  <div class="footer">
    <p>{{ $pdfAr($vendor->name) }} &middot; Generated {{ now()->format('M j, Y H:i') }}</p>
    <p>Confidential</p>
  </div>
</div>
</body>
</html>
