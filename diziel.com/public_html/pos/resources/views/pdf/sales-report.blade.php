@extends('pdf.layout')

@section('content')

<div class="header">
  <div>
    <div class="company-name">{{ $pdfAr($vendor->name) }}</div>
    <div class="company-sub">{{ $vendor->currency ?? 'USD' }} &middot; Sales Report</div>
  </div>
  <div class="doc-title">
    <h1>Sales Report</h1>
    <p>
      @if($dateFrom && $dateTo)
        {{ \Carbon\Carbon::parse($dateFrom)->format('M j, Y') }} – {{ \Carbon\Carbon::parse($dateTo)->format('M j, Y') }}
      @else
        All time
      @endif
      @if($branchName) &middot; {{ $pdfAr($branchName) }} @endif
      @if($paymentMethod) &middot; {{ ucfirst($paymentMethod) }} @endif
    </p>
  </div>
</div>

{{-- KPI row --}}
<div class="meta-row">
  <div class="meta-box">
    <div class="label">Total Orders</div>
    <div class="value">{{ number_format($summary['total_orders']) }}</div>
  </div>
  <div class="meta-box">
    <div class="label">Total Sales</div>
    <div class="value">{{ $currency }} {{ number_format($summary['total_sales'], 2) }}</div>
  </div>
  <div class="meta-box">
    <div class="label">Refunds</div>
    <div class="value">{{ $currency }} {{ number_format($summary['total_refunds'], 2) }}</div>
  </div>
  <div class="meta-box">
    <div class="label">Net Revenue</div>
    <div class="value">{{ $currency }} {{ number_format($summary['net_revenue'], 2) }}</div>
  </div>
  <div class="meta-box">
    <div class="label">Avg Order</div>
    <div class="value">{{ $currency }} {{ number_format($summary['avg_order_value'], 2) }}</div>
  </div>
</div>

{{-- Top products --}}
@if($products->count())
<p style="font-size:10px;font-weight:700;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.6px;">Top Products</p>
<table>
  <thead>
    <tr>
      <th>#</th>
      <th>Product</th>
      <th class="right">Units Sold</th>
      <th class="right">Revenue</th>
    </tr>
  </thead>
  <tbody>
    @foreach($products as $i => $row)
    <tr>
      <td style="color:#aaa;">{{ $i + 1 }}</td>
      <td>{{ $pdfAr($row->product_name) }}</td>
      <td class="right">{{ number_format($row->total_qty) }}</td>
      <td class="right">{{ $currency }} {{ number_format($row->total_revenue, 2) }}</td>
    </tr>
    @endforeach
  </tbody>
</table>
@endif

{{-- Orders table --}}
<p style="font-size:10px;font-weight:700;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.6px;">Orders</p>
<table>
  <thead>
    <tr>
      <th>Reference</th>
      <th>Date</th>
      <th>Branch</th>
      <th>Customer</th>
      <th>Method</th>
      <th class="right">Total</th>
      <th>Status</th>
    </tr>
  </thead>
  <tbody>
    @forelse($orders as $o)
    <tr>
      <td class="mono">{{ $o->reference }}</td>
      <td>{{ $o->paid_at?->format('M j, Y') }}</td>
      <td>{{ $pdfAr($o->branch?->name ?? '—') }}</td>
      <td>{{ $pdfAr($o->customer?->name ?? 'Walk-in') }}</td>
      <td>{{ ucfirst($o->payments->first()?->method ?? '—') }}</td>
      <td class="right">{{ $currency }} {{ number_format($o->total, 2) }}</td>
      <td>
        @php $s = $o->status; @endphp
        @if($s==='paid')<span class="badge badge-paid">Paid</span>
        @elseif($s==='refunded')<span class="badge badge-refunded">Refunded</span>
        @elseif(str_contains($s,'partial'))<span class="badge badge-partial">Partial</span>
        @else<span class="badge badge-cancelled">{{ ucfirst($s) }}</span>
        @endif
      </td>
    </tr>
    @empty
    <tr><td colspan="7" style="text-align:center;color:#aaa;padding:20px;">No orders in this period.</td></tr>
    @endforelse
  </tbody>
  @if($orders->count())
  <tfoot>
    <tr>
      <td colspan="5">Total ({{ $orders->count() }} orders)</td>
      <td class="right">{{ $currency }} {{ number_format($orders->sum('total'), 2) }}</td>
      <td></td>
    </tr>
  </tfoot>
  @endif
</table>

@endsection
