<?php

namespace App\Listeners;

use App\Events\RefundCompleted;
use App\Services\NotificationService;
use Illuminate\Contracts\Queue\ShouldQueue;

class NotifyRefundCompleted implements ShouldQueue
{
    public function __construct(private readonly NotificationService $notifications) {}

    public function handle(RefundCompleted $event): void
    {
        $refund = $event->refund->loadMissing('user');
        $cashier = $refund->user->name ?? null;

        $this->notifications->notifyVendor($refund->vendor_id, 'refund_completed', [
            'title'   => 'Refund processed',
            'message' => '$'.number_format((float) $refund->total, 2).' on order — '.($cashier ? "by {$cashier}" : 'processed'),
            'data'    => [
                'refund_id' => $refund->id,
                'order_id'  => $refund->order_id,
                'total'     => $refund->total,
                'reason'    => $refund->reason,
                'cashier'   => $cashier,
            ],
        ]);
    }
}
