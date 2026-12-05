<?php

namespace App\Notifications;

use App\Models\Product;
use Illuminate\Notifications\Notification;

class LowStockNotification extends Notification
{
    public function __construct(
        private readonly Product $product,
        private readonly string  $branchId,
        private readonly float   $currentStock,
    ) {}

    public function via(): array
    {
        return ['database'];
    }

    public function toDatabase(): array
    {
        return [
            'type'                => 'low_stock',
            'product_id'          => $this->product->id,
            'product_name'        => $this->product->name,
            'sku'                 => $this->product->sku,
            'branch_id'           => $this->branchId,
            'current_stock'       => $this->currentStock,
            'low_stock_threshold' => $this->product->low_stock_threshold,
        ];
    }
}
