<?php

namespace App\Services\Payment\Gateways;

use App\Exceptions\Payment\PaymentProcessingException;
use App\Models\Transaction;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class QiCardGatewayService
{
    private string $baseUrl;

    private string $terminalId;

    private string $username;

    private string $password;

    private ?string $apiKey;

    private ?string $webhookPublicKey;

    private ?string $webhookSecret;

    private bool $verifyWebhookSignature;

    public function __construct()
    {
        $config = config('payment.gateways.qicard', []);

        // Use config() only - never use env() directly in services
        $this->baseUrl = $config['base_url'] ?? 'https://uat-sandbox-3ds-api.qi.iq/api/v1';
        $this->terminalId = $config['terminal_id'] ?? '';
        $this->username = $config['username'] ?? '';
        $this->password = $config['password'] ?? '';
        $this->apiKey = $config['api_key'] ?? null;
        $this->webhookPublicKey = $config['webhook_public_key'] ?? null;
        $this->webhookSecret = $config['webhook_secret'] ?? null;
        $this->verifyWebhookSignature = $config['verify_webhook_signature'] ?? true;

        // Normalize base URL - remove trailing slash
        $this->baseUrl = rtrim($this->baseUrl, '/');
    }

    /**
     * Create a payment with QiCard.
     */
    public function createPayment(Transaction $transaction, array $options = []): array
    {
        // Validate required configuration
        if (empty($this->terminalId)) {
            throw new PaymentProcessingException('QiCard terminal ID is not configured.');
        }

        // Validate username and password are configured
        if (empty($this->username) || empty($this->password)) {
            throw new PaymentProcessingException('QiCard username and password are required for authentication.');
        }

        $requestId = $transaction->transaction_number;

        // Validate requestId format (max 36 characters as per QiCard docs)
        if (strlen($requestId) > 36) {
            Log::warning('QiCard requestId exceeds 36 characters, truncating', [
                'transaction_id' => $transaction->id,
                'original_request_id' => $requestId,
            ]);
            $requestId = substr($requestId, 0, 36);
        }

        $amount = $transaction->final_amount;
        // QiCard only supports IQD currency, force IQD regardless of transaction currency
        $currency = 'IQD';

        // Validate amount
        if ($amount <= 0) {
            throw new PaymentProcessingException(trans('messages.payment_amount_must_be_positive'));
        }

        // Format amount to 2 decimal places as required by QiCard API
        $amount = number_format((float) $amount, 2, '.', '');

        // Build callback URLs
        $finishUrl = $options['finish_url'] ?? route('payment.callback', ['transaction' => $transaction->id], true);
        $notificationUrl = $options['notification_url'] ?? route('payment.webhook', ['gateway' => 'qicard'], true);

        Log::debug('QiCard callback URLs', [
            'finish_url' => $finishUrl,
            'notification_url' => $notificationUrl,
            'app_url' => config('app.url'),
        ]);

        $payload = [
            'requestId' => $requestId,
            'amount' => (float) $amount, // Ensure it's a number, not string
            'currency' => $currency,
            'finishPaymentUrl' => $finishUrl,
            'notificationUrl' => $notificationUrl,
            'locale' => $options['locale'] ?? $this->normalizeLocale(app()->getLocale()),
        ];

        // Add customer info if available
        if ($transaction->user) {
            $customerInfo = [];

            // Split name into firstName and lastName if possible
            $nameParts = explode(' ', trim($transaction->user->name), 2);
            $customerInfo['firstName'] = $nameParts[0] ?? '';

            if (isset($nameParts[1])) {
                $customerInfo['lastName'] = $nameParts[1];
            }

            if (! empty($transaction->user->email)) {
                $customerInfo['email'] = $transaction->user->email;
            }

            if (! empty($transaction->user->phone)) {
                $customerInfo['phone'] = $transaction->user->phone;
            }

            // Only add customerInfo if we have at least firstName
            if (! empty($customerInfo['firstName'])) {
                $payload['customerInfo'] = $customerInfo;
            }
        }

        // Add browser info only if all required fields are present
        // According to QiCard docs, if browserInfo is provided, all required fields must be present
        if (isset($options['browser_info']) && is_array($options['browser_info'])) {
            $requiredBrowserFields = [
                'browserAcceptHeader',
                'browserIp',
                'browserJavaEnabled',
                'browserLanguage',
                'browserColorDepth',
                'browserScreenWidth',
                'browserScreenHeight',
                'browserTZ',
                'browserUserAgent',
            ];

            $hasAllRequiredFields = true;
            foreach ($requiredBrowserFields as $field) {
                if (! isset($options['browser_info'][$field])) {
                    $hasAllRequiredFields = false;
                    break;
                }
            }

            if ($hasAllRequiredFields) {
                $payload['browserInfo'] = $options['browser_info'];
            } else {
                Log::warning('QiCard browserInfo incomplete, skipping', [
                    'transaction_id' => $transaction->id,
                    'provided_fields' => array_keys($options['browser_info'] ?? []),
                ]);
            }
        }

        // Add additional info
        $payload['additionalInfo'] = [
            'trip_id' => (string) $transaction->trip_id,
            'transaction_id' => (string) $transaction->id,
        ];

        try {
            Log::info('QiCard payment creation request', [
                'transaction_id' => $transaction->id,
                'url' => "{$this->baseUrl}/payment",
                'payload' => $payload,
                'terminal_id' => $this->terminalId,
                'username' => $this->username,
                'has_password' => ! empty($this->password),
            ]);

            $response = $this->getHttpClient()
                ->post("{$this->baseUrl}/payment", $payload);

            Log::info('QiCard payment creation response received', [
                'transaction_id' => $transaction->id,
                'status' => $response->status(),
                'successful' => $response->successful(),
                'body_preview' => substr($response->body(), 0, 500),
            ]);

            if (! $response->successful()) {
                $errorBody = null;
                $errorMessage = 'Unknown error';

                try {
                    $errorBody = $response->json();
                } catch (\Exception $jsonException) {
                    // Response is not valid JSON
                    $errorMessage = sprintf('Invalid response format (Status: %d)', $response->status());
                    Log::warning('QiCard response is not valid JSON', [
                        'status' => $response->status(),
                        'body' => $response->body(),
                        'transaction_id' => $transaction->id,
                    ]);
                }

                if ($errorBody !== null) {
                    // QiCard error format: { "error": { "code": 1, "message": "ORDER_ALREADY_EXISTS" } }
                    if (isset($errorBody['error']['message'])) {
                        $errorMessage = $errorBody['error']['message'];
                        if (isset($errorBody['error']['code'])) {
                            $errorMessage = sprintf('[%d] %s', $errorBody['error']['code'], $errorMessage);
                        }
                    } elseif (isset($errorBody['message'])) {
                        $errorMessage = $errorBody['message'];
                    } elseif (! empty($response->body())) {
                        $errorMessage = sprintf('HTTP %d: %s', $response->status(), substr($response->body(), 0, 200));
                    }
                }

                Log::error('QiCard payment creation failed', [
                    'status' => $response->status(),
                    'body' => $response->body(),
                    'error' => $errorBody,
                    'transaction_id' => $transaction->id,
                    'request_payload' => $payload,
                    'base_url' => $this->baseUrl,
                ]);

                throw new PaymentProcessingException(
                    'Failed to create payment: '.$errorMessage
                );
            }

            $paymentData = $response->json();

            Log::info('QiCard payment creation successful', [
                'transaction_id' => $transaction->id,
                'payment_id' => $paymentData['paymentId'] ?? null,
            ]);

            return [
                'gateway_transaction_id' => $paymentData['paymentId'] ?? null,
                'form_url' => $paymentData['formUrl'] ?? null,
                'status' => $paymentData['status'] ?? 'CREATED',
                'request_id' => $paymentData['requestId'] ?? $requestId,
                'payment_id' => $paymentData['paymentId'] ?? null,
                'raw_response' => $paymentData,
            ];
        } catch (PaymentProcessingException $e) {
            // Re-throw PaymentProcessingException as-is
            throw $e;
        } catch (\Illuminate\Http\Client\ConnectionException $e) {
            // Network/connection errors
            Log::error('QiCard payment creation connection error', [
                'error' => $e->getMessage(),
                'transaction_id' => $transaction->id,
                'base_url' => $this->baseUrl,
            ]);

            throw new PaymentProcessingException(
                trans('messages.payment_gateway_connection_error', ['error' => $e->getMessage()])
            );
        } catch (\Exception $e) {
            Log::error('QiCard payment creation exception', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
                'transaction_id' => $transaction->id,
                'base_url' => $this->baseUrl,
                'payload' => $payload,
                'exception_class' => get_class($e),
            ]);

            throw new PaymentProcessingException(
                trans('messages.payment_gateway_error', ['error' => $e->getMessage()])
            );
        }
    }

    /**
     * Get payment status.
     */
    public function getPaymentStatus(string $paymentId): array
    {
        try {
            $response = $this->getHttpClient()
                ->get("{$this->baseUrl}/payment/{$paymentId}/status");

            if (! $response->successful()) {
                $errorBody = $response->json();
                $errorMessage = trans('messages.unknown_error');

                // QiCard error format: { "error": { "code": 1, "message": "ORDER_ALREADY_EXISTS" } }
                if (isset($errorBody['error']['message'])) {
                    $errorMessage = $errorBody['error']['message'];
                    if (isset($errorBody['error']['code'])) {
                        $errorMessage = sprintf('[%d] %s', $errorBody['error']['code'], $errorMessage);
                    }
                } elseif (isset($errorBody['message'])) {
                    $errorMessage = $errorBody['message'];
                }

                Log::error('QiCard get payment status failed', [
                    'status' => $response->status(),
                    'body' => $response->body(),
                    'error' => $errorBody,
                    'payment_id' => $paymentId,
                ]);

                throw new PaymentProcessingException(
                    trans('messages.payment_status_failed', ['error' => $errorMessage])
                );
            }

            return $response->json();
        } catch (\Exception $e) {
            Log::error('QiCard get payment status exception', [
                'error' => $e->getMessage(),
                'payment_id' => $paymentId,
            ]);

            throw new PaymentProcessingException(
                trans('messages.payment_status_error', ['error' => $e->getMessage()])
            );
        }
    }

    /**
     * Get payment status by request ID.
     */
    public function getPaymentStatusByRequest(string $requestId): array
    {
        try {
            $response = $this->getHttpClient()
                ->get("{$this->baseUrl}/payment/status/by/request/{$requestId}");

            if (! $response->successful()) {
                $errorBody = $response->json();
                $errorMessage = trans('messages.unknown_error');

                // QiCard error format: { "error": { "code": 1, "message": "ORDER_ALREADY_EXISTS" } }
                if (isset($errorBody['error']['message'])) {
                    $errorMessage = $errorBody['error']['message'];
                    if (isset($errorBody['error']['code'])) {
                        $errorMessage = sprintf('[%d] %s', $errorBody['error']['code'], $errorMessage);
                    }
                } elseif (isset($errorBody['message'])) {
                    $errorMessage = $errorBody['message'];
                }

                Log::error('QiCard get payment status by request failed', [
                    'status' => $response->status(),
                    'body' => $response->body(),
                    'error' => $errorBody,
                    'request_id' => $requestId,
                ]);

                throw new PaymentProcessingException(
                    trans('messages.payment_status_failed', ['error' => $errorMessage])
                );
            }

            return $response->json();
        } catch (\Exception $e) {
            Log::error('QiCard get payment status by request exception', [
                'error' => $e->getMessage(),
                'request_id' => $requestId,
            ]);

            throw new PaymentProcessingException(
                trans('messages.payment_status_error', ['error' => $e->getMessage()])
            );
        }
    }

    /**
     * Cancel a payment.
     */
    public function cancelPayment(string $paymentId): array
    {
        try {
            $response = $this->getHttpClient()
                ->post("{$this->baseUrl}/payment/{$paymentId}/cancel");

            if (! $response->successful()) {
                $errorBody = $response->json();
                $errorMessage = trans('messages.unknown_error');

                // QiCard error format: { "error": { "code": 1, "message": "ORDER_ALREADY_EXISTS" } }
                if (isset($errorBody['error']['message'])) {
                    $errorMessage = $errorBody['error']['message'];
                    if (isset($errorBody['error']['code'])) {
                        $errorMessage = sprintf('[%d] %s', $errorBody['error']['code'], $errorMessage);
                    }
                } elseif (isset($errorBody['message'])) {
                    $errorMessage = $errorBody['message'];
                }

                Log::error('QiCard cancel payment failed', [
                    'status' => $response->status(),
                    'body' => $response->body(),
                    'error' => $errorBody,
                    'payment_id' => $paymentId,
                ]);

                throw new PaymentProcessingException(
                    trans('messages.payment_cancel_failed', ['error' => $errorMessage])
                );
            }

            return $response->json();
        } catch (\Exception $e) {
            Log::error('QiCard cancel payment exception', [
                'error' => $e->getMessage(),
                'payment_id' => $paymentId,
            ]);

            throw new PaymentProcessingException(
                trans('messages.payment_cancel_error', ['error' => $e->getMessage()])
            );
        }
    }

    /**
     * Refund a payment.
     */
    public function refundPayment(string $paymentId, ?float $amount = null, ?string $reason = null): array
    {
        $payload = [];

        if ($amount !== null) {
            $payload['amount'] = $amount;
        }

        if ($reason) {
            $payload['message'] = $reason;
        }

        try {
            $response = $this->getHttpClient()
                ->post("{$this->baseUrl}/payment/{$paymentId}/refund", $payload);

            if (! $response->successful()) {
                $errorBody = $response->json();
                $errorMessage = trans('messages.unknown_error');

                // QiCard error format: { "error": { "code": 1, "message": "ORDER_ALREADY_EXISTS" } }
                if (isset($errorBody['error']['message'])) {
                    $errorMessage = $errorBody['error']['message'];
                    if (isset($errorBody['error']['code'])) {
                        $errorMessage = sprintf('[%d] %s', $errorBody['error']['code'], $errorMessage);
                    }
                } elseif (isset($errorBody['message'])) {
                    $errorMessage = $errorBody['message'];
                }

                Log::error('QiCard refund payment failed', [
                    'status' => $response->status(),
                    'body' => $response->body(),
                    'error' => $errorBody,
                    'payment_id' => $paymentId,
                ]);

                throw new PaymentProcessingException(
                    trans('messages.payment_refund_failed', ['error' => $errorMessage])
                );
            }

            return $response->json();
        } catch (\Exception $e) {
            Log::error('QiCard refund payment exception', [
                'error' => $e->getMessage(),
                'payment_id' => $paymentId,
            ]);

            throw new PaymentProcessingException(
                trans('messages.payment_refund_error', ['error' => $e->getMessage()])
            );
        }
    }

    /**
     * Process webhook notification.
     *
     * @param  array  $payload  The webhook payload
     * @param  string|null  $signature  The X-Signature header value (Base64 encoded)
     *
     * @throws PaymentProcessingException If signature verification fails
     */
    public function processWebhook(array $payload, ?string $signature = null): array
    {
        // Verify webhook signature if configured and signature is provided
        if ($this->verifyWebhookSignature && $signature !== null) {
            $this->verifyWebhookSignature($payload, $signature);
        }

        $paymentId = $payload['paymentId'] ?? null;
        $requestId = $payload['requestId'] ?? null;
        $status = $payload['status'] ?? null;
        $amount = $payload['amount'] ?? null;

        return [
            'payment_id' => $paymentId,
            'request_id' => $requestId,
            'status' => $status,
            'amount' => $amount,
            'raw_payload' => $payload,
        ];
    }

    /**
     * Verify webhook signature.
     *
     * According to QiCard documentation:
     * - Fields: paymentId, amount, currency, creationDate, status
     * - Concatenated with `|` separator (use `-` for null/empty values)
     * - SHA256 hash calculated
     * - Signature verified using RSA with public key
     *
     * @param  array  $payload  The webhook payload
     * @param  string  $signature  The X-Signature header value (Base64 encoded)
     *
     * @throws PaymentProcessingException If signature verification fails
     */
    private function verifyWebhookSignature(array $payload, string $signature): void
    {
        // If verification is disabled or no public key configured, skip
        if (! $this->verifyWebhookSignature) {
            return;
        }

        // If no public key configured, log warning but don't fail (for backward compatibility)
        if (empty($this->webhookPublicKey)) {
            Log::warning('QiCard webhook signature verification skipped: public key not configured');

            return;
        }

        // Prepare data string according to QiCard specification
        // Fields: paymentId, amount, currency, creationDate, status
        // According to docs: "Values of the Amount type are represented according to the format 0.00"
        $paymentId = $payload['paymentId'] ?? '-';
        $amount = '-';
        if (isset($payload['amount'])) {
            // Format amount to 2 decimal places as per QiCard specification
            $amount = number_format((float) $payload['amount'], 2, '.', '');
        }
        $currency = $payload['currency'] ?? '-';
        $creationDate = $payload['creationDate'] ?? ($payload['created_at'] ?? '-');
        $status = $payload['status'] ?? '-';

        // Concatenate with `|` separator
        $dataString = implode('|', [$paymentId, $amount, $currency, $creationDate, $status]);

        // Calculate SHA256 hash
        $hash = hash('sha256', $dataString, true);

        try {
            // Decode Base64 signature
            $signatureBytes = base64_decode($signature, true);

            if ($signatureBytes === false) {
                throw new PaymentProcessingException(trans('messages.webhook_signature_decode_failed'));
            }

            // Prepare public key (ensure proper PEM format)
            $publicKey = $this->preparePublicKey($this->webhookPublicKey);

            // Verify signature using RSA
            $verified = openssl_verify($hash, $signatureBytes, $publicKey, OPENSSL_ALGO_SHA256);

            if ($verified !== 1) {
                Log::error('QiCard webhook signature verification failed', [
                    'payment_id' => $paymentId,
                    'data_string' => $dataString,
                    'openssl_error' => openssl_error_string(),
                ]);

                throw new PaymentProcessingException(trans('messages.webhook_signature_verification_failed'));
            }

            Log::debug('QiCard webhook signature verified successfully', ['payment_id' => $paymentId]);
        } catch (\Exception $e) {
            if ($e instanceof PaymentProcessingException) {
                throw $e;
            }

            Log::error('QiCard webhook signature verification error', [
                'error' => $e->getMessage(),
                'payment_id' => $paymentId ?? null,
            ]);

            throw new PaymentProcessingException(
                trans('messages.webhook_signature_verification_error', ['error' => $e->getMessage()])
            );
        }
    }

    /**
     * Prepare public key for OpenSSL.
     *
     * Ensures the public key is in proper PEM format.
     */
    private function preparePublicKey(string $publicKey): string
    {
        // If already in PEM format, return as-is
        if (str_starts_with($publicKey, '-----BEGIN')) {
            return $publicKey;
        }

        // If it's a base64-encoded key without headers, add PEM headers
        if (! str_contains($publicKey, "\n")) {
            // Add line breaks every 64 characters and wrap with PEM headers
            $publicKey = chunk_split($publicKey, 64, "\n");
            $publicKey = "-----BEGIN PUBLIC KEY-----\n".trim($publicKey)."\n-----END PUBLIC KEY-----";
        }

        return $publicKey;
    }

    /**
     * Map QiCard status to our transaction status.
     */
    public function mapStatus(string $qicardStatus): string
    {
        return match ($qicardStatus) {
            'CREATED', 'FORM_SHOWED', 'AUTHENTICATION_REQUIRED', 'AUTHENTICATION_STARTED',
            'AUTHENTICATED', 'INITIALIZED', 'STARTED' => 'processing',
            'SUCCESS' => 'completed',
            'FAILED', 'ERROR', 'AUTHENTICATION_FAILED', 'EXPIRED' => 'failed',
            default => 'pending',
        };
    }

    /**
     * Get request headers for QiCard API.
     *
     * According to QiCard documentation:
     * - BasicAuth: HTTP Basic Authentication using username and password
     * - ApiKeyAuth: Uses X-Signature header for signature-based authentication (not implemented here)
     *
     * We use BasicAuth as the primary authentication method.
     */
    private function getHeaders(): array
    {
        $headers = [
            'X-Terminal-Id' => $this->terminalId,
            'Content-Type' => 'application/json',
            'Accept' => 'application/json',
        ];

        // Note: ApiKeyAuth in QiCard uses X-Signature header with signature-based authentication
        // which requires generating a signature. This is not implemented here.
        // We use BasicAuth (username/password) as documented in the API.

        return $headers;
    }

    /**
     * Get HTTP client with authentication.
     *
     * Uses BasicAuth (username/password) as per QiCard API documentation.
     */
    private function getHttpClient()
    {
        $client = Http::withHeaders($this->getHeaders());

        // Validate that username and password are configured
        if (empty($this->username) || empty($this->password)) {
            throw new PaymentProcessingException('QiCard username and password are required for authentication.');
        }

        // Use Basic Auth as per QiCard API documentation
        $client = $client->withBasicAuth($this->username, $this->password);

        return $client;
    }

    /**
     * Normalize locale code for QiCard (e.g., 'en' -> 'en_US').
     */
    private function normalizeLocale(string $locale): string
    {
        $localeMap = [
            'en' => 'en_US',
            'ar' => 'ar_IQ',
        ];

        return $localeMap[$locale] ?? $locale;
    }
}
