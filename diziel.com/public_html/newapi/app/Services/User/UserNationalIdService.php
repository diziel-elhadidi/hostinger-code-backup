<?php

namespace App\Services\User;

use App\Enums\User\IdVerificationStatus;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class UserNationalIdService
{
    private const DISK = 'public';

    private const BASE = 'users/national-id';

    private const MAX_BYTES = 10485760;

    /** @var list<string> */
    private const MIME_TYPES = [
        'image/jpeg',
        'image/png',
        'image/jpg',
        'image/webp',
        'image/heic',
        'image/heif',
        'application/pdf',
        'application/x-pdf',
    ];

    public function upload(User $user, UploadedFile $front, UploadedFile $back): User
    {
        return DB::transaction(function () use ($user, $front, $back) {
            $this->validateFile($front);
            $this->validateFile($back);

            if ($user->national_id_front_path) {
                Storage::disk(self::DISK)->delete($user->national_id_front_path);
            }
            if ($user->national_id_back_path) {
                Storage::disk(self::DISK)->delete($user->national_id_back_path);
            }

            $folder = self::BASE.'/'.$user->id;
            if (! Storage::disk(self::DISK)->exists($folder)) {
                Storage::disk(self::DISK)->makeDirectory($folder);
            }

            $frontPath = $front->storeAs($folder, 'front_'.Str::uuid().'.'.$this->extension($front), self::DISK);
            $backPath = $back->storeAs($folder, 'back_'.Str::uuid().'.'.$this->extension($back), self::DISK);

            if (! $frontPath || ! $backPath) {
                throw new \RuntimeException(trans('messages.national_id_upload_failed'));
            }

            $user->update([
                'national_id_front_path' => $frontPath,
                'national_id_back_path' => $backPath,
                'id_verification_status' => IdVerificationStatus::Pending,
                'id_rejection_reason' => null,
                'id_verified_at' => null,
                'id_verified_by' => null,
            ]);

            return $user->fresh(['idVerifier:id,name,email']);
        });
    }

    public function verify(User $target, int $adminUserId, ?string $rejectionReason): User
    {
        return DB::transaction(function () use ($target, $adminUserId, $rejectionReason) {
            if ($rejectionReason) {
                $target->update([
                    'id_verification_status' => IdVerificationStatus::Rejected,
                    'id_rejection_reason' => $rejectionReason,
                    'id_verified_at' => now(),
                    'id_verified_by' => $adminUserId,
                ]);
            } else {
                $target->update([
                    'id_verification_status' => IdVerificationStatus::Verified,
                    'id_rejection_reason' => null,
                    'id_verified_at' => now(),
                    'id_verified_by' => $adminUserId,
                ]);
            }

            return $target->fresh(['idVerifier:id,name,email']);
        });
    }

    /**
     * @return \Symfony\Component\HttpFoundation\StreamedResponse|\Illuminate\Http\Response
     */
    public function download(User $user, string $side)
    {
        $path = $side === 'back' ? $user->national_id_back_path : $user->national_id_front_path;

        if (! $path || ! Storage::disk(self::DISK)->exists($path)) {
            throw new \Symfony\Component\HttpKernel\Exception\NotFoundHttpException(trans('messages.national_id_file_not_found'));
        }

        return Storage::disk(self::DISK)->download($path);
    }

    private function validateFile(UploadedFile $file): void
    {
        if (! $file->isValid()) {
            throw ValidationException::withMessages([
                'file' => [trans('validation.uploaded', ['attribute' => trans('validation.attributes.file')])],
            ]);
        }

        if ($file->getSize() > self::MAX_BYTES) {
            throw ValidationException::withMessages([
                'file' => [trans('validation.document_file_size_exceeded', ['max' => '10MB'])],
            ]);
        }

        $mime = strtolower((string) $file->getMimeType());
        if (! in_array($mime, self::MIME_TYPES, true)) {
            throw ValidationException::withMessages([
                'file' => [trans('validation.document_file_type_not_allowed')],
            ]);
        }
    }

    private function extension(UploadedFile $file): string
    {
        $ext = strtolower((string) $file->getClientOriginalExtension());
        if ($ext === 'jpeg') {
            return 'jpg';
        }

        return $ext !== '' ? $ext : 'jpg';
    }
}
