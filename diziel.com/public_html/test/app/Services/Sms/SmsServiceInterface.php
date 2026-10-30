<?php

namespace App\Services\Sms;

interface SmsServiceInterface
{
    /**
     * Send SMS message to a phone number.
     *
     * @param  string  $phone  The recipient phone number
     * @param  string  $message  The message content
     * @return bool True if message was sent successfully, false otherwise
     */
    public function sendSms(string $phone, string $message): bool;
}
