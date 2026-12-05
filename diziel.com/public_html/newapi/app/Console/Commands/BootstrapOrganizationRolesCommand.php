<?php

namespace App\Console\Commands;

use App\Models\Organization;
use App\Models\Permission;
use App\Services\Organization\OrganizationRolesPermissionsBootstrapService;
use Illuminate\Console\Command;

class BootstrapOrganizationRolesCommand extends Command
{
    protected $signature = 'organization:bootstrap-roles
                            {organization_id? : Process only this organization ID}
                            {--force : Delete existing org roles/permissions first, then clone}';

    protected $description = 'Clone platform permission/role templates for organizations that do not have org-scoped data yet';

    public function handle(OrganizationRolesPermissionsBootstrapService $bootstrap): int
    {
        $singleId = $this->argument('organization_id');

        $query = Organization::query()->orderBy('id');
        if ($singleId !== null) {
            $query->where('id', (int) $singleId);
        }

        $organizations = $query->get();

        if ($organizations->isEmpty()) {
            $this->warn('No organizations found.');

            return self::FAILURE;
        }

        foreach ($organizations as $organization) {
            $hasOrgPermissions = Permission::where('organization_id', $organization->id)->exists();

            if ($hasOrgPermissions && ! $this->option('force')) {
                $this->line("Skip organization #{$organization->id} (already has permissions). Use --force to rebuild.");

                continue;
            }

            if ($hasOrgPermissions && $this->option('force')) {
                $bootstrap->purgeOrganizationRolesAndPermissions($organization->id);
                $this->warn("Cleared org-scoped roles & permissions for organization #{$organization->id}.");
            }

            $tenantAdmin = $organization->tenantAdmin;
            if (! $tenantAdmin) {
                $this->error("Organization #{$organization->id} has no tenant admin user; skip.");

                continue;
            }

            $bootstrap->bootstrap($organization, $tenantAdmin);
            $this->info("Bootstrapped roles & permissions for organization #{$organization->id}.");
        }

        return self::SUCCESS;
    }
}
