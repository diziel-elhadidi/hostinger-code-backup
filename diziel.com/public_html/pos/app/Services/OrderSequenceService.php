<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

/**
 * Atomic per-vendor order sequence counter.
 *
 * Uses a dedicated `vendor_order_sequences` table with a row-level exclusive
 * lock to guarantee no two orders for the same vendor receive the same number,
 * even under concurrent requests.
 */
class OrderSequenceService
{
    public function nextFor(string $vendorId): int
    {
        return DB::transaction(function () use ($vendorId) {
            $row = DB::table('vendor_order_sequences')
                ->where('vendor_id', $vendorId)
                ->lockForUpdate()
                ->first();

            $next = ($row ? (int) $row->last_number : 0) + 1;

            DB::table('vendor_order_sequences')->upsert(
                ['vendor_id' => $vendorId, 'last_number' => $next],
                ['vendor_id'],
                ['last_number'],
            );

            return $next;
        });
    }
}
