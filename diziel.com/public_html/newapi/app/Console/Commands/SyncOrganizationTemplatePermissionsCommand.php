<?php

namespace App\Console\Commands;

use App\Services\Organization\OrganizationTemplatePermissionsSyncService;
use Illuminate\Console\Command;

class SyncOrganizationTemplatePermissionsCommand extends Command
{
    protected $signature = 'organization:sync-template-permissions
                            {organization_id? : Only this organization ID}
                            {--dry-run : Show counts without writing}';

    protected $description = 'Copy missing platform permissions into each org and align org roles with template roles (admin, manager, support, viewer)';

    public function handle(OrganizationTemplatePermissionsSyncService $sync): int
    {
        $single = $this->argument('organization_id');
        $dryRun = (bool) $this->option('dry-run');

        $orgIds = $single !== null
            ? [(int) $single]
            : $sync->organizationIdsWithScopedPermissions();

        if ($orgIds === []) {
            $this->warn('No organizations with org-scoped permissions found.');

            return self::FAILURE;
        }

        if ($dryRun) {
            $this->warn('Dry run — no database changes.');
        }

        $totalCreated = 0;
        $totalRoles = 0;

        foreach ($orgIds as $orgId) {
            $stats = $sync->syncOrganization($orgId, $dryRun);
            $totalCreated += $stats['permissions_created'];
            $totalRoles += $stats['roles_synced'];

            if ($dryRun) {
                if ($stats['permissions_created'] > 0) {
                    $this->line(sprintf(
                        'Organization #%d — missing template permissions: %d (run without --dry-run to create them and re-sync roles).',
                        $orgId,
                        $stats['permissions_created']
                    ));
                } else {
                    $this->line("Organization #{$orgId} — no missing template permissions.");
                }

                continue;
            }

            if ($stats['permissions_created'] > 0 || $stats['roles_synced'] > 0) {
                $this->line(sprintf(
                    'Organization #%d — permissions created: %d, roles re-synced: %d',
                    $orgId,
                    $stats['permissions_created'],
                    $stats['roles_synced']
                ));
            } else {
                $this->line("Organization #{$orgId} — already up to date.");
            }
        }

        $this->newLine();
        if ($dryRun) {
            $this->info(sprintf(
                'Dry run done. Total missing permission rows across orgs: %d.',
                $totalCreated
            ));
        } else {
            $this->info(sprintf(
                'Done. Permissions created: %d. Role re-sync operations: %d.',
                $totalCreated,
                $totalRoles
            ));
        }

        return self::SUCCESS;
    }
}
