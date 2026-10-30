<?php

namespace App\Services\Sms;

use Illuminate\Support\Facades\Log;

class SmsGateway
{
    public function __construct(
        private readonly ZentraMsgService $zentraMsgService,
        private readonly BroadnetHttpService $broadnetHttpService,
        private readonly BroadnetSmppService $broadnetSmppService
    ) {}

    /**
     * Route message sending based on channel.
     *
     * @param  string  $channel  whatsapp|sms
     */
    public function send(string $phone, string $message, string $channel = 'whatsapp'): bool
    {
        $channel = strtolower(trim($channel));

        return match ($channel) {
            'whatsapp' => $this->zentraMsgService->sendSms($phone, $message),
            'sms' => $this->sendSmsFallback($phone, $message),
            default => $this->sendInvalidChannel($channel, $phone),
        };
    }

    private function sendSmsFallback(string $phone, string $message): bool
    {
        $method = config('sms.default', 'http_api');

        // If the project is configured to "zentra" globally, SMS should still go via Broadnet for now.
        // If configured to "smpp" globally, use SMPP; else use Broadnet HTTP.
        return match ($method) {
            'smpp' => $this->broadnetSmppService->sendSms($phone, $message),
            default => $this->broadnetHttpService->sendSms($phone, $message),
        };
    }

    private function sendInvalidChannel(string $channel, string $phone): bool
    {
        Log::warning('Invalid OTP channel requested', [
            'channel' => $channel,
            'phone' => $phone,
        ]);
        return false;
    }
}

