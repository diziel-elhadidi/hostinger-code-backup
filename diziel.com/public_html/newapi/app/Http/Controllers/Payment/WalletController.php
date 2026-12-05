<?php

namespace App\Http\Controllers\Payment;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Payment\WithdrawRequest;
use App\Http\Resources\Payment\TransactionResource;
use App\Http\Resources\Payment\WalletResource;
use App\Http\Resources\Payment\WalletTransactionCollection;
use App\Services\Payment\WalletService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Wallet', description: 'Driver wallet management endpoints')]
class WalletController extends Controller
{
    public function __construct(
        private readonly WalletService $walletService
    ) {}

    #[OA\Get(
        path: '/drivers/wallet',
        summary: 'Get driver wallet',
        tags: ['Wallet'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Wallet retrieved successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function show(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user->isDriver() || ! $user->driver) {
            return ApiResponse::error('Only drivers can access wallet', 403);
        }

        $balance = $this->walletService->getWalletBalance($user->driver);
        $wallet = $this->walletService->getOrCreateWallet($user->driver);

        return ApiResponse::success([
            'wallet' => new WalletResource($wallet),
            'balance' => $balance,
        ], 'Wallet retrieved successfully');
    }

    #[OA\Get(
        path: '/drivers/wallet/transactions',
        summary: 'Get wallet transactions',
        tags: ['Wallet'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Transactions retrieved successfully'),
        ]
    )]
    public function transactions(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user->isDriver() || ! $user->driver) {
            return ApiResponse::error('Only drivers can access wallet transactions', 403);
        }

        $filters = $request->only(['type', 'status', 'date_from', 'date_to']);
        $perPage = $request->get('limit', 15);

        $transactions = $this->walletService->getWalletTransactions(
            $user->driver,
            $filters,
            (int) $perPage
        );

        return ApiResponse::success(
            new WalletTransactionCollection($transactions),
            'Wallet transactions retrieved successfully'
        );
    }

    #[OA\Post(
        path: '/drivers/wallet/withdraw',
        summary: 'Request withdrawal',
        description: 'Request withdrawal of funds from driver wallet. Amount is moved to pending_balance until withdrawal is processed by admin. Only drivers can request withdrawals.',
        tags: ['Wallet'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['amount'],
                properties: [
                    new OA\Property(property: 'amount', type: 'number', format: 'float', example: 100.00, description: 'Withdrawal amount (must not exceed available balance)', minimum: 0.01),
                    new OA\Property(property: 'bank_name', type: 'string', nullable: true, example: 'Bank Name', description: 'Bank name for withdrawal'),
                    new OA\Property(property: 'account_holder', type: 'string', nullable: true, example: 'John Doe', description: 'Account holder name'),
                    new OA\Property(property: 'account_number', type: 'string', nullable: true, example: '1234567890', description: 'Bank account number'),
                    new OA\Property(property: 'routing_number', type: 'string', nullable: true, example: '123456', description: 'Bank routing number'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Withdrawal request created successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Withdrawal request created successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Transaction'),
                    ]
                )
            ),
            new OA\Response(response: 400, description: 'Insufficient balance'),
            new OA\Response(response: 403, description: 'Only drivers can request withdrawals'),
        ]
    )]
    public function withdraw(WithdrawRequest $request): JsonResponse
    {
        $user = $request->user();

        if (! $user->isDriver() || ! $user->driver) {
            return ApiResponse::error('Only drivers can request withdrawals', 403);
        }

        $withdrawal = $this->walletService->requestWithdrawal(
            $user->driver,
            $request->amount,
            $request->only(['bank_name', 'account_holder', 'account_number', 'routing_number'])
        );

        return ApiResponse::success(
            new TransactionResource($withdrawal),
            'Withdrawal request created successfully'
        );
    }
}
