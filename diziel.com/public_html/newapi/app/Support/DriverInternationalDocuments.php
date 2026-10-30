<?php

namespace App\Support;

use App\Enums\Document\Type;
use Illuminate\Http\Request;
use Illuminate\Validation\Validator;
use Illuminate\Http\UploadedFile;

/**
 * International / dual drivers need passport + residence permit uploads on registration/create.
 */
final class DriverInternationalDocuments
{
    /**
     * Whether passport and residence permit files are mandatory for this driver_type value.
     *
     * Supports Arabic (دولي، كلاهما) and English (international, both, local and international).
     */
    public static function requires(?string $driverType): bool
    {
        if ($driverType === null) {
            return false;
        }

        $t = trim($driverType);
        if ($t === '') {
            return false;
        }

        if (preg_match('/\p{Arabic}/u', $t)) {
            if (preg_match('/كلاهما/u', $t)) {
                return true;
            }
            if (preg_match('/دولي/u', $t)) {
                return true;
            }

            return false;
        }

        $lower = mb_strtolower($t);

        if (preg_match('/\b(international|both)\b/u', $lower)) {
            return true;
        }

        if (preg_match('/local\s*(and|&|,)\s*international/u', $lower)) {
            return true;
        }

        return false;
    }

    /**
     * Append top-level multipart files to the documents list for bulk upload.
     *
     * @param  array<int, mixed>  $documents
     * @return array<int, mixed>
     */
    public static function mergeUploadedFiles(Request $request, array $documents): array
    {
        $hasPassportRow = self::documentsInputDeclaresType($request, Type::Passport);
        $hasResidenceRow = self::documentsInputDeclaresType($request, Type::ResidencePermit);

        /** @var UploadedFile|null $passport */
        $passport = $request->file('passport_file');
        if (! $hasPassportRow && $passport instanceof UploadedFile && $passport->isValid()) {
            $documents[] = [
                'file' => $passport,
                'type' => Type::Passport->value,
                'is_required' => true,
            ];
        }

        /** @var UploadedFile|null $residence */
        $residence = $request->file('residence_permit_file');
        if (! $hasResidenceRow && $residence instanceof UploadedFile && $residence->isValid()) {
            $documents[] = [
                'file' => $residence,
                'type' => Type::ResidencePermit->value,
                'is_required' => true,
            ];
        }

        return $documents;
    }

    private static function documentsInputDeclaresType(Request $request, Type $type): bool
    {
        $documents = $request->input('documents', []);
        if (! is_array($documents)) {
            return false;
        }
        foreach ($documents as $row) {
            if (is_array($row) && ($row['type'] ?? '') === $type->value) {
                return true;
            }
        }

        return false;
    }

    /**
     * After validation: ensure international/both drivers submit passport + residence (dedicated files or documents[]).
     */
    public static function assertInternationalDocumentsPresent(Validator $validator, Request $request): void
    {
        if (! self::requires($request->input('driver_type'))) {
            return;
        }

        self::assertInternationalField($validator, $request, Type::Passport, 'passport_file');
        self::assertInternationalField($validator, $request, Type::ResidencePermit, 'residence_permit_file');
    }

    private static function assertInternationalField(
        Validator $validator,
        Request $request,
        Type $type,
        string $multipartField
    ): void {
        if (self::requestProvidesDocument($request, $type)) {
            return;
        }

        $uploaded = $request->file($multipartField);
        if ($uploaded instanceof UploadedFile && ! $uploaded->isValid()) {
            $validator->errors()->add(
                $multipartField,
                trans('validation.uploaded', ['attribute' => trans("validation.attributes.{$multipartField}")])
            );

            return;
        }

        $validator->errors()->add(
            $multipartField,
            trans('validation.required', ['attribute' => trans("validation.attributes.{$multipartField}")])
        );
    }

    private static function requestProvidesDocument(Request $request, Type $type): bool
    {
        $direct = match ($type) {
            Type::Passport => 'passport_file',
            Type::ResidencePermit => 'residence_permit_file',
            default => null,
        };
        if ($direct !== null) {
            $file = $request->file($direct);
            if ($file instanceof UploadedFile && $file->isValid()) {
                return true;
            }
        }

        $documents = $request->input('documents', []);
        if (! is_array($documents)) {
            return false;
        }

        foreach ($documents as $i => $row) {
            if (! is_array($row)) {
                continue;
            }
            if (($row['type'] ?? '') !== $type->value) {
                continue;
            }
            $file = $request->file('documents.'.$i.'.file');
            if ($file instanceof UploadedFile && $file->isValid()) {
                return true;
            }
        }

        return false;
    }
}
