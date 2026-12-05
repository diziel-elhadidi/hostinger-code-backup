@extends('pdf.layout')

@section('content')
@php
  $brandPrimary = $vendor->primary_color ?? '#111111';
  $logoDiskPath = $vendor->logo_url ? storage_path('app/public/'.$vendor->logo_url) : null;
@endphp

<div class="header">
  <div>
    @if($logoDiskPath && is_file($logoDiskPath))
      <img src="{{ $logoDiskPath }}" alt="" style="max-height:40px;margin-bottom:6px;object-fit:contain;">
    @endif
    <div class="company-name" style="color: {{ $brandPrimary }};">{{ $pdfAr($vendor->name) }}</div>
    @if($vendor->billing_email)
    <div class="company-sub">{{ $vendor->billing_email }}</div>
    @endif
  </div>
  <div class="doc-title">
    <h1>Invoice</h1>
    <p class="mono" style="font-family:monospace;font-size:13px;font-weight:700;color:#111;">{{ $order->reference }}</p>
    <p style="margin-top:4px;">
      @php $s = $order->status; @endphp
      @if($s==='paid')<span class="badge badge-paid">Paid</span>
      @elseif($s==='refunded')<span class="badge badge-refunded">Refunded</span>
      @elseif(str_contains($s,'partial'))<span class="badge badge-partial">Partial Refund</span>
      @else<span class="badge badge-cancelled">{{ ucfirst($s) }}</span>
      @endif
    </p>
  </div>
</div>

{{-- Bill info row --}}
<div class="meta-row" style="margin-bottom:24px;">
  <div class="meta-box">
    <div class="label">Date</div>
    <div class="value" style="font-size:12px;">{{ $order->paid_at?->format('M j, Y H:i') ?? $order->created_at->format('M j, Y H:i') }}</div>
  </div>
  <div class="meta-box">
    <div class="label">Branch</div>
    <div class="value" style="font-size:12px;">{{ $pdfAr($order->branch?->name ?? '—') }}</div>
  </div>
  <div class="meta-box">
    <div class="label">Cashier</div>
    <div class="value" style="font-size:12px;">{{ $pdfAr($order->user?->name ?? '—') }}</div>
  </div>
  @if($order->customer)
  <div class="meta-box">
    <div class="label">Customer</div>
    <div class="value" style="font-size:12px;">{{ $pdfAr($order->customer->name) }}</div>
    @if($order->customer->phone)
    <div style="font-size:9px;color:#888;margin-top:2px;">{{ $pdfAr($order->customer->phone) }}</div>
    @endif
  </div>
  @endif
</div>

{{-- Items table --}}
<table>
  <thead>
    <tr style="background: {{ $brandPrimary }}; color: #fff;">
      <th>Item</th>
      <th class="right">Unit Price</th>
      <th class="right">Qty</th>
      <th class="right">Discount</th>
      <th class="right">Total</th>
    </tr>
  </thead>
  <tbody>
    @foreach($order->items as $item)
    <tr>
      <td>{{ $pdfAr($item->product_name) }}</td>
      <td class="right">{{ $currency }} {{ number_format($item->unit_price, 2) }}</td>
      <td class="right">{{ $item->quantity }}</td>
      <td class="right">{{ (float)$item->discount > 0 ? $currency.' '.number_format($item->discount, 2) : '—' }}</td>
      <td class="right" style="font-weight:600;">{{ $currency }} {{ number_format($item->total, 2) }}</td>
    </tr>
    @endforeach
  </tbody>
</table>

{{-- Summary + payments side by side --}}
<div style="display:flex;justify-content:space-between;gap:24px;margin-top:4px;">

  {{-- Payments --}}
  <div style="flex:1;">
    @if($order->payments->count())
    <p style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#888;margin-bottom:6px;">Payments</p>
    <table style="width:100%;">
      <tbody>
        @foreach($order->payments as $p)
        <tr>
          <td style="padding:5px 8px;font-size:10px;border-bottom:1px solid #f0f0f0;">{{ ucfirst($p->method) }}</td>
          <td style="padding:5px 8px;font-size:10px;text-align:right;border-bottom:1px solid #f0f0f0;font-weight:600;">{{ $currency }} {{ number_format($p->amount, 2) }}</td>
        </tr>
        @endforeach
      </tbody>
    </table>
    @endif

    @if($order->note)
    <p style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#888;margin-top:14px;margin-bottom:4px;">Note</p>
    <p style="font-size:10px;color:#444;">{{ $pdfAr($order->note) }}</p>
    @endif
  </div>

  {{-- Totals summary --}}
  <div class="summary">
    <div class="summary-row">
      <span class="s-label">Subtotal</span>
      <span class="s-value">{{ $currency }} {{ number_format($order->subtotal, 2) }}</span>
    </div>
    @if((float)$order->discount > 0)
    <div class="summary-row">
      <span class="s-label">Discount</span>
      <span class="s-value" style="color:#dc2626;">− {{ $currency }} {{ number_format($order->discount, 2) }}</span>
    </div>
    @endif
    <div class="summary-row">
      <span class="s-label">Tax</span>
      <span class="s-value">{{ $currency }} {{ number_format($order->tax, 2) }}</span>
    </div>
    <div class="summary-row">
      <span class="s-label">Total</span>
      <span class="s-value">{{ $currency }} {{ number_format($order->total, 2) }}</span>
    </div>
  </div>
</div>

{{-- Refunds --}}
@if($order->refunds->count())
<div style="margin-top:24px;">
  <p style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#888;margin-bottom:6px;">Refunds</p>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Reason</th>
        <th>Cashier</th>
        <th class="right">Amount</th>
      </tr>
    </thead>
    <tbody>
      @foreach($order->refunds as $r)
      <tr>
        <td>{{ $r->created_at->format('M j, Y') }}</td>
        <td>{{ $pdfAr($r->reason ?? '—') }}</td>
        <td>{{ $pdfAr($r->user?->name ?? '—') }}</td>
        <td class="right" style="color:#dc2626;font-weight:600;">− {{ $currency }} {{ number_format($r->total, 2) }}</td>
      </tr>
      @endforeach
    </tbody>
  </table>
</div>
@endif

{{-- Order tracking QR — generated locally via simplesoftwareio/simple-qrcode (no external requests) --}}
@if(!empty($trackingUrl))
@php
  $qrSvg = \SimpleSoftwareIO\QrCode\Facades\QrCode::format('svg')->size(72)->margin(0)->generate($trackingUrl);
  $qrDataUri = 'data:image/svg+xml;base64,' . base64_encode($qrSvg);
@endphp
<div style="margin-top:28px;border-top:1px solid #f0f0f0;padding-top:18px;display:flex;align-items:center;gap:16px;">
  <img src="{{ $qrDataUri }}" alt="Track Order QR" style="width:72px;height:72px;flex-shrink:0;" />
  <div>
    <p style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#888;margin-bottom:4px;">Track Your Order</p>
    <p style="font-size:9px;color:#444;line-height:1.5;">Scan the QR code or visit:</p>
    <p style="font-size:8px;color:#777;word-break:break-all;margin-top:2px;">{{ $trackingUrl }}</p>
  </div>
</div>
@endif

@endsection
