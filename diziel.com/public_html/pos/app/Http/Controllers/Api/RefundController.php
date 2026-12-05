<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Refund\StoreRefundRequest;
use App\Http\Resources\RefundResource;
use App\Services\RefundService;
use Illuminate\Http\JsonResponse;

class RefundController extends Controller
{
    public function __construct(private readonly RefundService $refundService) {}

    public function store(StoreRefundRequest $request, string $order): JsonResponse
    {
        $refund = $this->refundService->createRefund(
            $order,
            $request->validated(),
            $request->user(),
        );

        return (new RefundResource($refund))
            ->response()
            ->setStatusCode(201);
    }
}
