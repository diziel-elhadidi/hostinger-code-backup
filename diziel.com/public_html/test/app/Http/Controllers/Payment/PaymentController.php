<?php

namespace App\Http\Controllers\Payment;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Payment\InitiatePaymentRequest;
use App\Http\Resources\Payment\TransactionResource;
use App\Models\Transaction;
use App\Models\Trip;
use App\Services\Payment\Gateways\QiCardGatewayService;
use App\Services\Payment\TransactionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Payments', description: 'Payment processing endpoints')]
class PaymentController extends Controller
{
    public function __construct(
        private readonly TransactionService $transactionService
    ) {}

    #[OA\Post(
        path: '/payments/initiate',
        summary: 'Initiate payment for trip',
        description: 'Creates or retrieves existing transaction and initiates payment processing with the payment gateway. Returns payment form URL for redirect. Trip must be accepted before payment can be initiated.',
        tags: ['Payments'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['trip_id', 'payment_method', 'payment_gateway'],
                properties: [
                    new OA\Property(property: 'trip_id', type: 'integer', example: 1, description: 'Trip ID to initiate payment for'),
                    new OA\Property(property: 'payment_method', type: 'string', enum: ['credit_card', 'debit_card', 'wallet', 'cash'], example: 'credit_card', description: 'Payment method'),
                    new OA\Property(property: 'payment_gateway', type: 'string', enum: ['qicard'], example: 'qicard', description: 'Payment gateway to use'),
                    new OA\Property(property: 'finish_url', type: 'string', format: 'uri', nullable: true, description: 'Custom finish URL (optional, defaults to callback route)'),
                    new OA\Property(property: 'notification_url', type: 'string', format: 'uri', nullable: true, description: 'Custom webhook URL (optional, defaults to webhook route)'),
                    new OA\Property(property: 'locale', type: 'string', enum: ['en', 'ar'], nullable: true, example: 'en', description: 'Payment form locale'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Payment initiated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Payment initiated successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'transaction', ref: '#/components/schemas/Transaction'),
                                new OA\Property(property: 'payment_data', type: 'object'),
                                new OA\Property(property: 'payment_id', type: 'string', nullable: true, description: 'QiCard payment ID (UUID) - required by bank for transaction tracking', example: '935e93e1-c74b-45ac-8e95-e11e817eb48f'),
                                new OA\Property(property: 'form_url', type: 'string', format: 'uri', nullable: true, description: 'Payment form URL to redirect user'),
                                new OA\Property(property: 'redirect_url', type: 'string', format: 'uri', nullable: true, description: 'Alias for form_url'),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 403, description: 'Unauthorized access to trip'),
            new OA\Response(response: 404, description: 'Trip not found'),
            new OA\Response(response: 422, description: 'Trip must be accepted before payment'),
        ]
    )]
    public function initiate(InitiatePaymentRequest $request): JsonResponse
    {
        $trip = Trip::with(['primaryTransaction.coupon'])->findOrFail($request->trip_id);

        // Check if trip belongs to user
        if ($trip->user_id !== $request->user()->id) {
            return ApiResponse::error('Unauthorized access to trip', 403);
        }

        // Check if trip is accepted
        if (! $trip->isAccepted()) {
            return ApiResponse::error('Trip must be accepted before payment', 422);
        }

        // Create or get existing transaction
        if ($trip->primaryTransaction) {
            $transaction = $this->transactionService->getById($trip->primaryTransaction->id);

            // Prevent re-initiation if already completed
            if ($transaction->status === \App\Enums\Transaction\Status::Completed) {
                return ApiResponse::error('Payment already completed', 422);
            }

            // If transaction failed, create a new one for retry
            if ($transaction->status === \App\Enums\Transaction\Status::Failed) {
                $transaction = $this->transactionService->retryPayment($transaction);
            } elseif (in_array($transaction->status, [\App\Enums\Transaction\Status::Pending, \App\Enums\Transaction\Status::Processing], true)) {
                // If transaction is already processing, check if payment already exists in gateway
                if ($transaction->payment_gateway_transaction_id) {
                    // Payment already created in gateway, return existing payment info
                    $gatewayResponse = $transaction->payment_gateway_response ?? [];
                    $formUrl = $gatewayResponse['formUrl'] ?? $gatewayResponse['form_url'] ?? null;

                    if ($formUrl) {
                        return ApiResponse::success([
                            'transaction' => new TransactionResource($transaction),
                            'payment_data' => [
                                'transaction_id' => $transaction->id,
                                'status' => $transaction->status->value,
                                'payment_method' => $transaction->payment_method?->value,
                            ],
                            'payment_id' => $transaction->payment_gateway_transaction_id,
                            'form_url' => $formUrl,
                            'redirect_url' => $formUrl,
                        ], 'Payment already initiated. Use the form URL to complete payment.');
                    }
                }

                // Transaction exists but no gateway payment ID - create new transaction to avoid duplicate requestId
                Log::info('Transaction exists with processing status but no gateway payment ID, creating new transaction', [
                    'existing_transaction_id' => $transaction->id,
                    'transaction_number' => $transaction->transaction_number,
                ]);
                $transaction = $this->transactionService->createPaymentTransaction($trip, $trip->coupon);
            }
        } else {
            $transaction = $this->transactionService->createPaymentTransaction($trip, $trip->coupon);
        }

        // Handle cash payment separately (no gateway processing needed)
        $paymentMethod = $request->payment_method ?? \App\Enums\Payment\Method::CreditCard;
        if ($paymentMethod === \App\Enums\Payment\Method::Cash->value) {
            // Update transaction with cash payment method (payment will be completed when trip is completed)
            $transaction->update([
                'payment_method' => \App\Enums\Payment\Method::Cash,
                'status' => \App\Enums\Transaction\Status::Pending,
            ]);

            $transaction->refresh();
            $transaction->load(['user', 'driver.user', 'trip', 'coupon']);

            return ApiResponse::success([
                'transaction' => new TransactionResource($transaction),
                'payment_data' => [
                    'transaction_id' => $transaction->id,
                    'status' => 'pending',
                    'payment_method' => 'cash',
                    'message' => 'Cash payment will be processed when trip is completed',
                ],
            ], 'Cash payment method selected. Payment will be processed when trip is completed.');
        }

        // Initiate payment processing for non-cash methods
        $paymentData = [
            'payment_method' => $paymentMethod,
            'payment_gateway' => $request->payment_gateway,
        ];

        $paymentInitiation = $this->transactionService->processPayment($transaction, $paymentData);

        // Refresh transaction to get updated payment_gateway_transaction_id
        $transaction->refresh();

        return ApiResponse::success([
            'transaction' => new TransactionResource($transaction),
            'payment_data' => $paymentInitiation,
            'payment_id' => $paymentInitiation['payment_id'] ?? $transaction->payment_gateway_transaction_id ?? null, // QiCard payment ID for bank reference
            'form_url' => $paymentInitiation['form_url'] ?? null,
            'redirect_url' => $paymentInitiation['form_url'] ?? null, // For frontend redirect
        ], 'Payment initiated successfully');
    }

    #[OA\Get(
        path: '/payments/{id}/status',
        summary: 'Get payment status',
        description: 'Retrieve the current status of a payment transaction',
        tags: ['Payments'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'id', in: 'path', required: true, description: 'Transaction ID', schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Payment status retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Payment status retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'transaction', ref: '#/components/schemas/Transaction'),
                                new OA\Property(property: 'status', type: 'string', enum: ['pending', 'processing', 'completed', 'failed', 'refunded'], example: 'processing'),
                                new OA\Property(property: 'payment_status', type: 'string', enum: ['pending', 'paid', 'unpaid', 'refunded'], nullable: true, example: 'pending'),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 404, description: 'Transaction not found'),
        ]
    )]
    public function status(int $id): JsonResponse
    {
        $transaction = $this->transactionService->getById($id);

        return ApiResponse::success([
            'transaction' => new TransactionResource($transaction),
            'status' => $transaction->status->value,
            'payment_status' => $transaction->trip?->payment_status?->value,
        ], 'Payment status retrieved successfully');
    }

    #[OA\Post(
        path: '/payments/webhook/{gateway}',
        summary: 'Payment webhook endpoint',
        description: 'Receives payment status updates from payment gateway. Public endpoint (no authentication required). Always returns 200 OK to acknowledge receipt. Supported gateway: qicard',
        tags: ['Payments'],
        parameters: [
            new OA\Parameter(name: 'gateway', in: 'path', required: true, description: 'Payment gateway name', schema: new OA\Schema(type: 'string', enum: ['qicard'], example: 'qicard')),
            new OA\Parameter(name: 'X-Signature', in: 'header', required: false, description: 'Base64-encoded RSA signature for webhook verification', schema: new OA\Schema(type: 'string')),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'requestId', type: 'string', nullable: true, description: 'Original request ID (transaction number)', example: '20250226-171349-023'),
                    new OA\Property(property: 'paymentId', type: 'string', nullable: true, description: 'Gateway payment ID (UUID)', example: '935e93e1-c74b-45ac-8e95-e11e817eb48f'),
                    new OA\Property(property: 'status', type: 'string', description: 'Payment status from gateway', example: 'SUCCESS', enum: ['SUCCESS', 'FAILED', 'CANCELED', 'PENDING', 'CREATED']),
                    new OA\Property(property: 'canceled', type: 'boolean', nullable: true, description: 'Whether payment was canceled', example: false),
                    new OA\Property(property: 'amount', type: 'number', nullable: true, description: 'Payment amount', example: 3000),
                    new OA\Property(property: 'confirmedAmount', type: 'number', nullable: true, description: 'Confirmed payment amount', example: 3000),
                    new OA\Property(property: 'currency', type: 'string', nullable: true, description: 'Payment currency', example: 'IQD'),
                    new OA\Property(property: 'paymentType', type: 'string', nullable: true, description: 'Payment type', example: 'CARD'),
                    new OA\Property(property: 'creationDate', type: 'string', format: 'date-time', nullable: true, description: 'Payment creation date', example: '2025-02-26T17:13:51'),
                    new OA\Property(
                        property: 'details',
                        type: 'object',
                        nullable: true,
                        description: 'Payment details',
                        properties: [
                            new OA\Property(property: 'resultCode', type: 'string', nullable: true, example: '00'),
                            new OA\Property(property: 'rrn', type: 'string', nullable: true, example: '505700009817'),
                            new OA\Property(property: 'authId', type: 'string', nullable: true, example: '123456'),
                            new OA\Property(property: 'authDate', type: 'string', format: 'date-time', nullable: true, example: '2025-02-26T17:21:06'),
                            new OA\Property(property: 'maskedPan', type: 'string', nullable: true, example: '521372******8582'),
                            new OA\Property(property: 'paymentSystem', type: 'string', nullable: true, example: 'MASTER_CARD'),
                        ]
                    ),
                    new OA\Property(property: 'withoutAuthenticate', type: 'boolean', nullable: true, description: 'Whether payment was made without authentication', example: false),
                    new OA\Property(property: 'additionalInfo', type: 'object', nullable: true, description: 'Additional information', example: []),
                ],
                example: [
                    'requestId' => '20250226-171349-023',
                    'paymentId' => '935e93e1-c74b-45ac-8e95-e11e817eb48f',
                    'status' => 'SUCCESS',
                    'canceled' => false,
                    'amount' => 3000,
                    'confirmedAmount' => 3000,
                    'currency' => 'IQD',
                    'paymentType' => 'CARD',
                    'creationDate' => '2025-02-26T17:13:51',
                    'details' => [
                        'resultCode' => '00',
                        'rrn' => '505700009817',
                        'authId' => '123456',
                        'authDate' => '2025-02-26T17:21:06',
                        'maskedPan' => '521372******8582',
                        'paymentSystem' => 'MASTER_CARD',
                    ],
                    'withoutAuthenticate' => false,
                    'additionalInfo' => [],
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Webhook received and processed',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'status', type: 'string', example: 'ok'),
                    ]
                )
            ),
        ]
    )]
    /**
     * Handle payment webhook from QiCard.
     */
    public function webhook(Request $request, string $gateway): JsonResponse
    {
        if ($gateway !== 'qicard') {
            Log::warning('Unsupported gateway in webhook', ['gateway' => $gateway]);

            return response()->json(['status' => 'error', 'message' => 'Unsupported gateway'], 200);
        }

        try {
            $payload = $request->all();
            $signature = $request->header('X-Signature');

            Log::info('QiCard webhook received', [
                'payload' => $payload,
                'has_signature' => ! empty($signature),
            ]);

            // Validate payload has required fields
            if (empty($payload['requestId']) && empty($payload['paymentId'])) {
                Log::warning('Webhook payload missing requestId and paymentId', ['payload' => $payload]);

                return response()->json(['status' => 'error', 'message' => 'Missing identifiers'], 200);
            }

            $gatewayService = app(QiCardGatewayService::class);
            $webhookData = $gatewayService->processWebhook($payload, $signature);

            // Find transaction by request ID first, then by payment ID
            $transaction = null;
            if (! empty($webhookData['request_id'])) {
                $transaction = Transaction::where('transaction_number', $webhookData['request_id'])->first();
            }

            if (! $transaction && ! empty($webhookData['payment_id'])) {
                $transaction = Transaction::where('payment_gateway_transaction_id', $webhookData['payment_id'])->first();
            }

            if (! $transaction) {
                Log::warning('Transaction not found for webhook', [
                    'request_id' => $webhookData['request_id'] ?? null,
                    'payment_id' => $webhookData['payment_id'] ?? null,
                ]);

                return response()->json(['status' => 'ok'], 200); // Return 200 to prevent retries
            }

            // Check if status is valid
            if (empty($webhookData['status'])) {
                Log::warning('Webhook missing status', ['transaction_id' => $transaction->id]);

                return response()->json(['status' => 'error', 'message' => 'Missing status'], 200);
            }

            // Verify amount matches (prevent amount tampering)
            if (isset($payload['amount']) && abs((float) $payload['amount'] - (float) $transaction->final_amount) > 0.01) {
                Log::error('Webhook amount mismatch', [
                    'transaction_id' => $transaction->id,
                    'expected_amount' => $transaction->final_amount,
                    'received_amount' => $payload['amount'],
                ]);

                return response()->json(['status' => 'error', 'message' => 'Amount mismatch'], 200);
            }

            // Map QiCard status to our status
            $mappedStatus = $gatewayService->mapStatus($webhookData['status']);

            // Update transaction based on status
            if ($mappedStatus === 'completed') {
                // Pass the full payload as gateway response
                $this->transactionService->completeTransaction($transaction, $payload);
            } elseif ($mappedStatus === 'failed') {
                $failureReason = $payload['message'] ?? $payload['error'] ?? 'Payment failed';
                $this->transactionService->failTransaction($transaction, $failureReason);
            }
            // For 'processing' status, we don't update - it's already processing

            // Always return 200 OK to acknowledge webhook
            return response()->json(['status' => 'ok'], 200);
        } catch (\Exception $e) {
            Log::error('Webhook processing error', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
                'gateway' => $gateway,
            ]);

            // Still return 200 to prevent retries for invalid requests
            return response()->json(['status' => 'error', 'message' => $e->getMessage()], 200);
        }
    }

    #[OA\Get(
        path: '/payments/callback/{transaction}',
        summary: 'Payment callback endpoint',
        description: 'Handles user redirect after payment completion. Public endpoint (no authentication required). Updates transaction status based on gateway response.',
        tags: ['Payments'],
        parameters: [
            new OA\Parameter(name: 'transaction', in: 'path', required: true, description: 'Transaction ID', schema: new OA\Schema(type: 'integer', example: 1)),
            new OA\Parameter(name: 'status', in: 'query', required: false, description: 'Payment status from gateway', schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'paymentId', in: 'query', required: false, description: 'Gateway payment ID', schema: new OA\Schema(type: 'string')),
            new OA\Parameter(name: 'requestId', in: 'query', required: false, description: 'Original request ID', schema: new OA\Schema(type: 'string')),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Payment status updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Payment status updated'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'transaction', ref: '#/components/schemas/Transaction'),
                                new OA\Property(property: 'status', type: 'string', enum: ['pending', 'processing', 'completed', 'failed', 'refunded']),
                                new OA\Property(property: 'payment_status', type: 'string', enum: ['pending', 'paid', 'unpaid', 'refunded'], nullable: true),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 400, description: 'Invalid transaction'),
            new OA\Response(response: 404, description: 'Transaction not found'),
            new OA\Response(response: 500, description: 'Failed to process callback'),
        ]
    )]
    /**
     * Handle payment callback (redirect from payment gateway).
     */
    public function callback(Request $request, Transaction $transaction): JsonResponse
    {
        // QiCard redirects user here after payment
        $status = $request->get('status');
        $paymentId = $request->get('paymentId');
        $requestId = $request->get('requestId');

        // Verify transaction matches
        if ($requestId && $transaction->transaction_number !== $requestId) {
            Log::warning('Transaction mismatch in callback', [
                'transaction_id' => $transaction->id,
                'expected_request_id' => $transaction->transaction_number,
                'received_request_id' => $requestId,
            ]);

            return ApiResponse::error('Invalid transaction', 400);
        }

        // Get latest status from gateway
        try {
            $gatewayService = app(QiCardGatewayService::class);

            // Try to get status from gateway
            $gatewayStatus = null;
            try {
                if ($paymentId) {
                    $gatewayStatus = $gatewayService->getPaymentStatus($paymentId);
                } elseif ($requestId) {
                    $gatewayStatus = $gatewayService->getPaymentStatusByRequest($requestId);
                }
            } catch (\Exception $e) {
                Log::warning('Failed to get status from gateway, using callback status', [
                    'transaction_id' => $transaction->id,
                    'error' => $e->getMessage(),
                ]);
                // Continue with callback status if gateway check fails
            }

            // Use gateway status if available, otherwise use callback status
            $finalStatus = $gatewayStatus['status'] ?? $status;
            $mappedStatus = $gatewayService->mapStatus($finalStatus);

            // Update transaction based on status
            if ($mappedStatus === 'completed') {
                $this->transactionService->completeTransaction(
                    $transaction,
                    $gatewayStatus ?? ['status' => $status]
                );
            } elseif ($mappedStatus === 'failed') {
                $failureReason = $gatewayStatus['message'] ?? $gatewayStatus['error'] ?? 'Payment failed';
                $this->transactionService->failTransaction($transaction, $failureReason);
            }

            // Reload transaction to get updated status with relationships
            $transaction->refresh();
            $transaction->load(['user', 'driver.user', 'trip', 'coupon']);

            return ApiResponse::success([
                'transaction' => new TransactionResource($transaction),
                'status' => $transaction->status->value,
                'payment_status' => $transaction->trip?->payment_status?->value,
            ], 'Payment status updated');
        } catch (\Exception $e) {
            Log::error('Callback processing error', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
                'transaction_id' => $transaction->id,
            ]);

            return ApiResponse::error('Failed to process callback', 500);
        }
    }

    #[OA\Get(
        path: '/payments/gateway-transactions',
        summary: 'Get payment gateway transaction IDs',
        description: 'Retrieve payment_id (payment_gateway_transaction_id) for different transaction types (success, refund, cancel). Useful for bank reporting and integration tracking.',
        tags: ['Payments'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'type', in: 'query', required: false, description: 'Filter by transaction type', schema: new OA\Schema(type: 'string', enum: ['success', 'refund', 'cancel'], example: 'success')),
            new OA\Parameter(name: 'date_from', in: 'query', required: false, description: 'Filter from date (Y-m-d)', schema: new OA\Schema(type: 'string', format: 'date', example: '2025-01-01')),
            new OA\Parameter(name: 'date_to', in: 'query', required: false, description: 'Filter to date (Y-m-d)', schema: new OA\Schema(type: 'string', format: 'date', example: '2025-01-31')),
            new OA\Parameter(name: 'limit', in: 'query', required: false, description: 'Limit results', schema: new OA\Schema(type: 'integer', example: 100)),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Payment gateway transaction IDs retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Payment gateway transaction IDs retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'integration_completed_at', type: 'string', format: 'date-time', nullable: true, description: 'Payment gateway integration completion date'),
                                new OA\Property(property: 'integration_status', type: 'string', example: 'completed'),
                                new OA\Property(property: 'gateway', type: 'string', example: 'qicard'),
                                new OA\Property(
                                    property: 'transactions',
                                    type: 'array',
                                    description: 'List of transactions with payment_id and reference_number',
                                    items: new OA\Items(
                                        type: 'object',
                                        properties: [
                                            new OA\Property(property: 'transaction_id', type: 'integer', example: 1),
                                            new OA\Property(property: 'reference_number', type: 'string', example: 'TXN-20250127-ABC12345', description: 'Internal transaction number'),
                                            new OA\Property(property: 'payment_id', type: 'string', example: '935e93e1-c74b-45ac-8e95-e11e817eb48f', description: 'QiCard payment ID (UUID)'),
                                            new OA\Property(property: 'type', type: 'string', example: 'payment', enum: ['payment', 'refund']),
                                            new OA\Property(property: 'status', type: 'string', example: 'completed', enum: ['completed', 'failed', 'cancelled', 'pending']),
                                            new OA\Property(property: 'amount', type: 'number', example: 3000),
                                            new OA\Property(property: 'currency', type: 'string', example: 'IQD'),
                                            new OA\Property(property: 'created_at', type: 'string', format: 'date-time', example: '2025-01-27T10:00:00Z'),
                                            new OA\Property(property: 'processed_at', type: 'string', format: 'date-time', nullable: true, example: '2025-01-27T10:05:00Z'),
                                            new OA\Property(
                                                property: 'qicard_response',
                                                type: 'object',
                                                nullable: true,
                                                description: 'Full QiCard webhook response',
                                                properties: [
                                                    new OA\Property(property: 'requestId', type: 'string', example: '20250226-171349-023'),
                                                    new OA\Property(property: 'paymentId', type: 'string', example: '935e93e1-c74b-45ac-8e95-e11e817eb48f'),
                                                    new OA\Property(property: 'status', type: 'string', example: 'SUCCESS'),
                                                    new OA\Property(property: 'canceled', type: 'boolean', example: false),
                                                    new OA\Property(property: 'amount', type: 'number', example: 3000),
                                                    new OA\Property(property: 'confirmedAmount', type: 'number', example: 3000),
                                                    new OA\Property(property: 'currency', type: 'string', example: 'IQD'),
                                                    new OA\Property(property: 'paymentType', type: 'string', example: 'CARD'),
                                                    new OA\Property(property: 'creationDate', type: 'string', format: 'date-time', example: '2025-02-26T17:13:51'),
                                                ]
                                            ),
                                        ]
                                    )
                                ),
                                new OA\Property(
                                    property: 'summary',
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'total', type: 'integer', example: 3),
                                        new OA\Property(property: 'success', type: 'integer', example: 1),
                                        new OA\Property(property: 'refund', type: 'integer', example: 1),
                                        new OA\Property(property: 'cancel', type: 'integer', example: 1),
                                    ]
                                ),
                            ]
                        ),
                    ]
                )
            ),
        ]
    )]
    /**
     * Get payment gateway transaction IDs for bank reporting.
     */
    public function gatewayTransactions(Request $request): JsonResponse
    {
        $type = $request->get('type'); // success, refund, cancel
        $dateFrom = $request->get('date_from');
        $dateTo = $request->get('date_to');
        $limit = $request->get('limit', 100);

        $query = Transaction::whereNotNull('payment_gateway_transaction_id')
            ->where('payment_gateway', 'qicard');

        // Filter by type
        if ($type === 'success') {
            $query->where('status', \App\Enums\Transaction\Status::Completed)
                ->where('type', \App\Enums\Transaction\Type::Payment);
        } elseif ($type === 'refund') {
            $query->where('type', \App\Enums\Transaction\Type::Refund)
                ->where('status', \App\Enums\Transaction\Status::Completed);
        } elseif ($type === 'cancel') {
            $query->whereIn('status', [
                \App\Enums\Transaction\Status::Failed,
                \App\Enums\Transaction\Status::Cancelled,
            ]);
        }

        // Filter by date range
        if ($dateFrom) {
            $query->whereDate('created_at', '>=', $dateFrom);
        }
        if ($dateTo) {
            $query->whereDate('created_at', '<=', $dateTo);
        }

        $transactions = $query->orderBy('created_at', 'desc')
            ->limit($limit)
            ->get(['id', 'transaction_number', 'payment_gateway_transaction_id', 'type', 'status', 'amount', 'final_amount', 'currency', 'payment_gateway_response', 'created_at', 'processed_at']);

        // Get integration completion date (first successful transaction date or config)
        $firstTransaction = Transaction::whereNotNull('payment_gateway_transaction_id')
            ->where('payment_gateway', 'qicard')
            ->where('status', \App\Enums\Transaction\Status::Completed)
            ->orderBy('processed_at', 'asc')
            ->first();

        $integrationCompletedAt = $firstTransaction?->processed_at?->toIso8601String()
            ?? config('payment.integration_completed_at')
            ?? now()->toIso8601String();

        $formattedTransactions = $transactions->map(function ($transaction) {
            // Extract QiCard response data
            $gatewayResponse = $transaction->payment_gateway_response ?? [];

            return [
                'transaction_id' => $transaction->id,
                'reference_number' => $transaction->transaction_number, // Reference number for bank
                'transaction_number' => $transaction->transaction_number, // Keep for backward compatibility
                'payment_id' => $transaction->payment_gateway_transaction_id,
                'type' => $transaction->type?->value,
                'status' => $transaction->status?->value,
                'amount' => $transaction->final_amount,
                'currency' => $transaction->currency ?? 'IQD',
                'created_at' => $transaction->created_at?->toIso8601String(),
                'processed_at' => $transaction->processed_at?->toIso8601String(),
                // Include full QiCard response for bank reference (matching QiCard documentation format)
                'qicard_response' => [
                    'requestId' => $gatewayResponse['requestId'] ?? $transaction->transaction_number,
                    'paymentId' => $gatewayResponse['paymentId'] ?? $transaction->payment_gateway_transaction_id,
                    'status' => $gatewayResponse['status'] ?? null,
                    'canceled' => $gatewayResponse['canceled'] ?? false,
                    'amount' => $gatewayResponse['amount'] ?? $transaction->final_amount,
                    'confirmedAmount' => $gatewayResponse['confirmedAmount'] ?? null,
                    'currency' => $gatewayResponse['currency'] ?? ($transaction->currency ?? 'IQD'),
                    'paymentType' => $gatewayResponse['paymentType'] ?? null,
                    'creationDate' => $gatewayResponse['creationDate'] ?? null,
                    'details' => $gatewayResponse['details'] ?? null,
                    'withoutAuthenticate' => $gatewayResponse['withoutAuthenticate'] ?? false,
                    'additionalInfo' => $gatewayResponse['additionalInfo'] ?? [],
                ],
            ];
        });

        return ApiResponse::success([
            'integration_completed_at' => $integrationCompletedAt,
            'integration_status' => 'completed',
            'gateway' => 'qicard',
            'transactions' => $formattedTransactions,
            'summary' => [
                'total' => $transactions->count(),
                'success' => $transactions->where('status', \App\Enums\Transaction\Status::Completed)
                    ->where('type', \App\Enums\Transaction\Type::Payment)->count(),
                'refund' => $transactions->where('type', \App\Enums\Transaction\Type::Refund)->count(),
                'cancel' => $transactions->whereIn('status', [
                    \App\Enums\Transaction\Status::Failed,
                    \App\Enums\Transaction\Status::Cancelled,
                ])->count(),
            ],
        ], 'Payment gateway transaction IDs retrieved successfully');
    }
}
