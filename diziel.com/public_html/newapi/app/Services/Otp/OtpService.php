<?php

namespace App\Services\Otp;

use App\Models\User;
use App\Services\Sms\SmsGateway;
use Carbon\Carbon;
use Illuminate\Support\Facades\Log;

class OtpService
{
    /**
     * OTP expiration time in minutes.
     */
    private const OTP_EXPIRATION_MINUTES = 10;

    public function __construct(
        private readonly SmsGateway $smsGateway
    ) {}

    /**
     * Generate a 4-digit OTP code.
     *
     * @return string 4-digit OTP code
     */
    public function generateOtp(): string
    {
        return str_pad((string) rand(1000, 9999), 4, '0', STR_PAD_LEFT);
    }

    /**
     * Send OTP to user's phone number.
     *
     * Generates a random OTP, stores it in the database, and sends it via SMS.
     *
     * @param  User  $user  The user to send OTP to
     * @return array Returns ['otp' => string, 'sms_sent' => bool]
     */
    public function sendOtp(User $user, string $channel = 'whatsapp'): array
    {
        $otpCode = $this->generateOtp();
        $expiresAt = Carbon::now()->addMinutes(self::OTP_EXPIRATION_MINUTES);

        $user->update([
            'otp_code' => $otpCode,
            'otp_expires_at' => $expiresAt,
        ]);

        // Send OTP via SMS service
        $message = __('messages.otp_sms_message', ['code' => $otpCode], app()->getLocale());
        if (empty($message) || $message === 'messages.otp_sms_message') {
            // Fallback message if translation is not available
            $message = "Your OTP code is: {$otpCode}. Valid for ".self::OTP_EXPIRATION_MINUTES.' minutes.';
        }

        Log::info('Sending OTP', [
            'user_id' => $user->id,
            'phone' => $user->phone,
            'channel' => $channel,
            'otp_code' => $otpCode,
            'message' => $message,
            'message_length' => strlen($message),
        ]);

        $smsSent = $this->smsGateway->send($user->phone, $message, $channel);

        if (! $smsSent) {
            Log::warning('Failed to send OTP', [
                'user_id' => $user->id,
                'phone' => $user->phone,
                'channel' => $channel,
            ]);
            // OTP is still saved in database, but SMS sending failed
            // This allows the system to continue working even if SMS fails
        }

        return [
            'otp' => $otpCode,
            'sms_sent' => $smsSent,
        ];
    }

    /**
     * Verify OTP code for a user.
     *
     * @param  User  $user  The user to verify OTP for
     * @param  string  $otpCode  The OTP code to verify
     * @param  bool  $clearAfterVerification  Whether to clear OTP after successful verification (default: true)
     * @return bool True if OTP is valid, false otherwise
     */
    public function verifyOtp(User $user, string $otpCode, bool $clearAfterVerification = true): bool
    {
        // Check if user has an OTP
        if (! $user->otp_code || ! $user->otp_expires_at) {
            return false;
        }

        // Check if OTP is expired
        if (Carbon::now()->isAfter($user->otp_expires_at)) {
            return false;
        }

        // Check if OTP code matches
        if ($user->otp_code !== $otpCode) {
            return false;
        }

        // Clear OTP after successful verification (if requested)
        if ($clearAfterVerification) {
            $user->update([
                'otp_code' => null,
                'otp_expires_at' => null,
            ]);
        }

        return true;
    }

    /**
     * Check if user has a valid OTP (not expired).
     *
     * @param  User  $user  The user to check
     * @return bool True if user has a valid OTP, false otherwise
     */
    public function hasValidOtp(User $user): bool
    {
        if (! $user->otp_code || ! $user->otp_expires_at) {
            return false;
        }

        return Carbon::now()->isBefore($user->otp_expires_at);
    }

    /**
     * Clear OTP for a user.
     *
     * @param  User  $user  The user to clear OTP for
     */
    public function clearOtp(User $user): void
    {
        $user->update([
            'otp_code' => null,
            'otp_expires_at' => null,
        ]);
    }
}
