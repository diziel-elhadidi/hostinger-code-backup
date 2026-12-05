<?php

namespace App\Services\Sms;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class ZentraMsgService implements SmsServiceInterface
{
    private string $baseUrl;
    private string $apiToken;
    private string $deviceUuid;
    private int $timeout;

    public function __construct()
    {
        $this->baseUrl = rtrim((string) config('sms.zentra.base_url', 'https://api.zentramsg.com/v1'), '/');
        $this->apiToken = (string) config('sms.zentra.api_token', '');
        $this->deviceUuid = (string) config('sms.zentra.device_uuid', '');
        $this->timeout = (int) config('sms.zentra.timeout', 30);
    }

    public function sendSms(string $phone, string $message): bool
    {
        if ($this->apiToken === '' || $this->deviceUuid === '') {
            Log::warning('Zentra credentials not configured', [
                'has_api_token' => $this->apiToken !== '',
                'has_device_uuid' => $this->deviceUuid !== '',
            ]);
            return false;
        }

        $to = $this->normalizePhoneToInternationalDigits($phone);
        $endpoint = "{$this->baseUrl}/messages";

        try {
            $response = Http::timeout($this->timeout)
                ->asMultipart()
                ->withHeaders([
                    'x-api-token' => $this->apiToken,
                    'Accept' => 'application/json',
                ])
                ->post($endpoint, [
                    ['name' => 'device_uuid', 'contents' => $this->deviceUuid],
                    ['name' => 'type_message', 'contents' => 'text'],
                    ['name' => 'type_contact', 'contents' => 'numbers'],
                    // API examples sometimes show ids as array; multipart format supports ids[]
                    ['name' => 'ids[]', 'contents' => $to],
                    ['name' => 'text_message', 'contents' => $message],
                ]);

            if ($response->successful() && (bool) $response->json('success') === true) {
                Log::info('OTP message sent via Zentra', [
                    'to' => $to,
                    'device_uuid' => $this->deviceUuid,
                    'message_id' => $response->json('data.id'),
                    'status' => $response->json('data.status'),
                ]);
                return true;
            }

            Log::error('Failed to send message via Zentra', [
                'to' => $to,
                'status' => $response->status(),
                'body' => $response->body(),
            ]);
        } catch (\Throwable $e) {
            Log::error('Zentra send exception', [
                'to' => $to,
                'error' => $e->getMessage(),
            ]);
        }

        return false;
    }

    /**
     * Zentra expects numbers like 201234567890 (no +). Existing OTP docs suggest Egypt default.
     */
    private function normalizePhoneToInternationalDigits(string $phone): string
    {
        $phone = preg_replace('/[\s\-\(\)]/', '', $phone);
        if ($phone === null) {
            $phone = '';
        }

        $phone = ltrim($phone, '+');

        // Convert Egyptian 0XXXXXXXXXX to 20XXXXXXXXXX
        if (str_starts_with($phone, '0')) {
            $phone = '20'.substr($phone, 1);
        }

        // Convert 00CC... to CC...
        if (str_starts_with($phone, '00')) {
            $phone = substr($phone, 2);
        }

        return $phone;
    }
}

