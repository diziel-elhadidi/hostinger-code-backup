<?php

namespace App\Http\Requests\Concerns;

trait AuthorizesOrganizationAdmin
{
    protected function authorizeTenantOrSuperAdmin(): bool
    {
        $user = $this->user();
        if (! $user) {
            return false;
        }
        if ($user->isSuperAdmin()) {
            return true;
        }

        return $user->isOrganizationStaff();
    }
}
