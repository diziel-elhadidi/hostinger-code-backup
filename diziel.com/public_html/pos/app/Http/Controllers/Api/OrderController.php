<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Order\StoreOrderRequest;
use App\Http\Requests\Order\UpdateOrderFulfillmentStatusRequest;
use App\Http\Resources\OrderResource;
use App\Models\Order;
use App\Services\FirebaseService;
use App\Services\NotificationService;
use App\Services\PushNotificationService;
use App\Services\OrderService;
use App\Support\OrderFulfillmentStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class OrderController extends Controller
{
    public function __construct(
        private readonly OrderService $orderService,
        private readonly NotificationService $notifications,
        private readonly FirebaseService $firebase,
        private readonly PushNotificationService $pushNotifications,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $orders = Order::with(['user', 'customer', 'payments'])
            ->withCount('items')
            ->where('vendor_id', $request->user()->vendor_id)
            ->when($request->search, function ($q) use ($request) {
                $q->where(function ($inner) use ($request) {
                    $inner->where('reference', 'like', "%{$request->search}%")
                          ->orWhereHas('customer', fn ($cq) =>
                              $cq->where('name', 'like', "%{$request->search}%")
                          );
                });
            })
            ->when($request->status, fn ($q) => $q->where('status', $request->status))
            ->when($request->fulfillment_status, fn ($q) => $q->where('fulfillment_status', $request->fulfillment_status))
            ->when($request->channel, fn ($q) => $q->where('channel', $request->channel))
            ->when($request->branch_id, fn ($q) => $q->where('branch_id', $request->branch_id))
            ->when($request->date_from, fn ($q) => $q->whereDate('created_at', '>=', $request->date_from))
            ->when($request->date_to,   fn ($q) => $q->whereDate('created_at', '<=', $request->date_to))
            ->latest()
            ->paginate($request->integer('per_page', 20));

        return OrderResource::collection($orders);
    }

    public function show(Request $request, string $order): OrderResource|JsonResponse
    {
        $order = Order::with([
            'user', 'customer', 'items', 'payments',
            'refunds.items.orderItem', 'refunds.payments', 'refunds.user',
        ])
            ->where('vendor_id', $request->user()->vendor_id)
            ->find($order);

        if (! $order) {
            return response()->json(['message' => 'Order not found.', 'code' => 'not_found'], 404);
        }

        return new OrderResource($order);
    }

    public function store(StoreOrderRequest $request): JsonResponse
    {
        $result = $this->orderService->createOrder(
            $request->validated(),
            $request->user(),
        );

        $resource = (new OrderResource($result['order']))
            ->additional(['change' => $result['change']]);

        return $resource->response()->setStatusCode(201);
    }

    public function updateStatus(UpdateOrderFulfillmentStatusRequest $request, string $order): OrderResource|JsonResponse
    {
        $orderModel = Order::query()
            ->where('vendor_id', $request->user()->vendor_id)
            ->with(['user', 'customer', 'payments'])
            ->find($order);

        if (! $orderModel) {
            return response()->json(['message' => 'Order not found.', 'code' => 'not_found'], 404);
        }

        $validated = $request->validated();

        if (isset($validated['fulfillment_status'])) {
            $to = $validated['fulfillment_status'];
            $from = $orderModel->fulfillment_status ?? OrderFulfillmentStatus::PREPARING;
            $allowed = OrderFulfillmentStatus::allowedTransitionsFrom($from);

            if (! in_array($to, $allowed, true)) {
                return response()->json([
                    'message' => 'This status change is not allowed.',
                    'code' => 'invalid_fulfillment_transition',
                ], 422);
            }

            $orderModel->fulfillment_status = $to;

            $this->notifications->notifyVendor($orderModel->vendor_id, 'order_status_updated', [
                'title'           => 'Order status updated',
                'message'         => "Order {$orderModel->reference} is now {$to}.",
                'exclude_user_id' => $request->user()->id,
                'data'            => [
                    'order_id'            => $orderModel->id,
                    'reference'           => $orderModel->reference,
                    'fulfillment_status'  => $to,
                    'previous_status'     => $from,
                ],
            ]);

            if ($to === OrderFulfillmentStatus::COMPLETED) {
                $this->firebase->logEvent('order_completed', [
                    'vendor_id' => $orderModel->vendor_id,
                    'order_id'  => $orderModel->id,
                    'value'     => (float) $orderModel->total,
                ]);
            }

            if ($to === OrderFulfillmentStatus::READY) {
                $userIds = $this->pushNotifications->recipientUserIds($orderModel->vendor_id, $request->user()->id);
                $this->pushNotifications->sendToVendorUserIds(
                    $orderModel->vendor_id,
                    $userIds,
                    'Order ready for pickup',
                    "{$orderModel->reference} is ready · tap to view.",
                    [
                        'type'      => 'order_ready',
                        'order_id'  => $orderModel->id,
                        'reference' => $orderModel->reference,
                    ],
                );
            }
        }

        if (isset($validated['payment_status'])) {
            if ($validated['payment_status'] === 'pending') {
                $orderModel->status = 'pending';
                $orderModel->paid_at = null;
            } else {
                $orderModel->status = 'paid';
                $orderModel->paid_at = $orderModel->paid_at ?? now();
            }
        }

        $orderModel->save();

        return new OrderResource($orderModel->fresh(['user', 'customer', 'payments']));
    }
}
