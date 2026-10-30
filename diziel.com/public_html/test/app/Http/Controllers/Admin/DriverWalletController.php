<?php

namespace App\Http\Controllers\Admin;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\DriverDepositRequest;
use App\Http\Requests\Admin\ShowDriverWalletRequest;
use App\Http\Resources\Payment\TransactionResource;
use App\Http\Resources\Payment\WalletResource;
use App\Models\Driver;
use App\Services\Payment\WalletService;
use Illuminate\Http\JsonResponse;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Admin Driver Wallet', description: 'Admin endpoints for managing driver wallets')]
class DriverWalletController extends Controller
{
    public function __construct(
        private readonly WalletService $walletService
    ) {}

    #[OA\Post(
        path: '/admin/drivers/{driver}/wallet/deposit',
        summary: 'Add manual deposit to driver wallet',
        description: 'Admin can manually add deposit to driver wallet when driver pays cash to settle debt. Only SuperAdmins can access this endpoint.',
        tags: ['Admin Driver Wallet'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['amount'],
                properties: [
                    new OA\Property(property: 'amount', type: 'number', format: 'float', example: 150.00, description: 'Deposit amount', minimum: 0.01),
                    new OA\Property(property: 'description', type: 'string', nullable: true, example: 'سداد دين - نقدي', description: 'Deposit description'),
                    new OA\Property(property: 'reference_number', type: 'string', nullable: true, example: 'REF-123456', description: 'Reference number (receipt number, etc.)'),
                    new OA\Property(property: 'metadata', type: 'object', nullable: true, example: ['payment_method' => 'cash', 'receipt_number' => 'R-123'], description: 'Additional metadata'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Deposit added successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Deposit added successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Transaction'),
                    ]
                )
            ),
            new OA\Response(response: 403, description: 'Only SuperAdmins can add deposits'),
            new OA\Response(response: 404, description: 'Driver not found'),
        ]
    )]
    public function deposit(DriverDepositRequest $request, Driver $driver): JsonResponse
    {
        $metadata = $request->metadata ?? [];

        if ($request->has('reference_number') && $request->reference_number) {
            $metadata['reference_number'] = $request->reference_number;
        }

        $description = $request->description ?? 'Manual deposit by admin';

        $transaction = $this->walletService->creditWalletForDeposit(
            $driver,
            $request->amount,
            $description,
            $request->reference_number,
            $metadata
        );

        return ApiResponse::success(
            new TransactionResource($transaction),
            'Deposit added successfully'
        );
    }

    #[OA\Get(
        path: '/admin/drivers/{driver}/wallet',
        summary: 'Get driver wallet',
        description: 'Get driver wallet details. Only SuperAdmins can access this endpoint.',
        tags: ['Admin Driver Wallet'],
        security: [['session' => []]],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Wallet retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Wallet retrieved successfully'),
                        new OA\Property(property: 'data', type: 'object', properties: [
                            new OA\Property(property: 'wallet', type: 'object', description: 'Wallet information'),
                            new OA\Property(property: 'balance', type: 'object'),
                        ]),
                    ]
                )
            ),
        ]
    )]
    public function show(ShowDriverWalletRequest $request, Driver $driver): JsonResponse
    {
        $wallet = $this->walletService->getOrCreateWallet($driver);

        // Refresh wallet to get latest data
        $wallet->refresh();

        $balance = $this->walletService->getWalletBalance($driver);

        return ApiResponse::success([
            'wallet' => new WalletResource($wallet),
            'balance' => $balance,
        ], 'Wallet retrieved successfully');
    }
}
