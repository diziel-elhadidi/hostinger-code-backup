<?php

namespace App\Jobs;

use Illuminate\Support\Facades\Storage;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/**
 * Future-ready export job placeholder for heavy report exports.
 *
 * This is intentionally lightweight for now; APIs continue synchronous behavior.
 * A later phase can move expensive exports to queued generation + download URLs.
 */
class GenerateReportExportJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(
        public readonly string $vendorId,
        public readonly string $reportType,
        public readonly array $filters = [],
        public readonly string $format = 'xlsx',
        public readonly ?string $requestedBy = null
    ) {}

    public function handle(): void
    {
        // Future-ready scaffold: keep sync exports intact while preparing async output contract.
        $payload = [
            'vendor_id' => $this->vendorId,
            'report_type' => $this->reportType,
            'filters' => $this->filters,
            'format' => $this->format,
            'requested_by' => $this->requestedBy,
            'generated_at' => now()->toIso8601String(),
            'status' => 'queued_stub',
            'download_path' => null,
            'download_url' => null,
        ];

        $relativePath = sprintf(
            'exports/reports/%s/%s-%s.json',
            $this->vendorId,
            $this->reportType,
            now()->format('YmdHis')
        );

        Storage::disk('local')->put($relativePath, json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    }
}
