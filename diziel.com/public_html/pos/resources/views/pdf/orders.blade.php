@extends('pdf.layout')

@section('content')

<div class="header">
  <div>
    <div class="company-name">{{ $pdfAr($vendor->name) }}</div>
    <div class="company-sub">{{ $vendor->currency ?? 'USD' }} &middot; Orders List</div>
  </div>
  <div class="doc-title">
    <h1>Orders</h1>
    <p>
      @if($dateFrom) From {{ \Carbon\Carbon::parse($dateFrom)->format('M j, Y') }} @endif
      @if($dateTo) to {{ \Carbon\Carbon::parse($dateTo)->format('M j, Y') }} @endif
      @if($status && $status !== 'all') &middot; {{ ucfirst($status) }} @endif
    </p>
  </div>
</div>

<div class="meta-row">
  <div class="meta-box">
    <div class="label">Total Orders</div>
    <div class="value">{{ number_format($orders->count()) }}</div>
  </div>
  <div class="meta-box">
    <div class="label">Total Revenue</div>
    <div class="value">{{ $currency }} {{ number_format($orders->sum('total'), 2) }}</div>
  </div>
  <div class="meta-box">
    <div class="label">Avg Order Value</div>
    <div class="value">{{ $currency }} {{ $orders->count() ? number_format($orders->avg('total'), 2) : '0.00' }}</div>
  </div>
</div>

<table>
  <thead>
    <tr>
      <th>Reference</th>
      <th>Date</th>
      <th>Cashier</th>
      <th>Customer</th>
      <th>Items</th>
      <th class="right">Subtotal</th>
      <th class="right">Tax</th>
      <th class="right">Total</th>
      <th>Status</th>
    </tr>
  </thead>
  <tbody>
    @forelse($orders as $o)
    <tr>
      <td class="mono">{{ $o->reference }}</td>
      <td>{{ $o->paid_at?->format('M j, Y') ?? $o->created_at->format('M j, Y') }}</td>
      <td>{{ $pdfAr($o->user?->name ?? '—') }}</td>
      <td>{{ $pdfAr($o->customer?->name ?? 'Walk-in') }}</td>
      <td style="text-align:center;">{{ $o->items_count }}</td>
      <td class="right">{{ number_format($o->subtotal, 2) }}</td>
      <td class="right">{{ number_format($o->tax, 2) }}</td>
      <td class="right" style="font-weight:700;">{{ $currency }} {{ number_format($o->total, 2) }}</td>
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
    <tr><td colspan="9" style="text-align:center;color:#aaa;padding:20px;">No orders found.</td></tr>
    @endforelse
  </tbody>
  @if($orders->count())
  <tfoot>
    <tr>
      <td colspan="7" style="font-weight:700;">Total</td>
      <td class="right" style="font-weight:700;">{{ $currency }} {{ number_format($orders->sum('total'), 2) }}</td>
      <td></td>
    </tr>
  </tfoot>
  @endif
</table>

@endsection
