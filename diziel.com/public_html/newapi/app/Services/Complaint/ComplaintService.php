<?php

namespace App\Services\Complaint;

use App\Enums\Complaint\Status;
use App\Exceptions\Complaint\ComplaintNotFoundException;
use App\Exceptions\Complaint\ComplaintStateException;
use App\Models\Complaint;
use App\Models\User;
use App\Traits\AppliesFilters;
use App\Traits\HandlesPagination;
use App\Traits\HasCacheKeys;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class ComplaintService
{
    use AppliesFilters;
    use HandlesPagination;
    use HasCacheKeys;

    /**
     * Get complaints for a user based on their role.
     *
     * Users and drivers see their own complaints (filtered by user_id),
     * and SuperAdmins see all complaints.
     *
     * @param  User  $user  The user requesting complaints
     * @param  int|null  $perPage  Number of complaints per page (default: 15)
     * @return LengthAwarePaginator Paginated complaints collection
     */
    public function getComplaintsForUser(User $user, ?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        if ($user->isSuperAdmin()) {
            // SuperAdmin sees all complaints with filtering support
            $query = Complaint::with(['user', 'resolver', 'complaintable']);

            // Apply filters for SuperAdmin
            $this->applyFilters($query);

            return $query->latest()
                ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
        }

        if ($user->isOrganizationStaff()) {
            return Complaint::query()
                ->with(['user', 'resolver', 'complaintable'])
                ->forOrganizationOrPlatform((int) $user->organization_id)
                ->latest()
                ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
        }

        // Users and drivers see their own complaints
        return Complaint::where('user_id', $user->id)
            ->with(['user', 'resolver', 'complaintable'])
            ->latest()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Check if a user can view a specific complaint.
     *
     * Users and drivers can see their own complaints.
     * SuperAdmins can see all complaints.
     *
     * @param  Complaint  $complaint  The complaint to check access for
     * @param  User  $user  The user requesting access
     * @return bool True if user can view the complaint, false otherwise
     */
    public function canUserViewComplaint(Complaint $complaint, User $user): bool
    {
        // SuperAdmins can see all complaints
        if ($user->isSuperAdmin()) {
            return true;
        }

        // Organization dashboard: complaints in org scope (same as list filter)
        if ($user->isOrganizationStaff()) {
            $orgId = (int) $user->organization_id;

            return Complaint::query()
                ->whereKey($complaint->id)
                ->forOrganizationOrPlatform($orgId)
                ->exists();
        }

        // Users and drivers can see their own complaints
        return $complaint->user_id === $user->id;
    }

    /**
     * Get a single complaint by ID with relationships.
     *
     * @throws ComplaintNotFoundException
     */
    public function getById(int $id): Complaint
    {
        $cacheKey = $this->complaintFullKey($id);

        $complaint = Cache::remember($cacheKey, now()->addMinutes(5), function () use ($id) {
            return Complaint::with(['user', 'resolver', 'complaintable'])
                ->find($id);
        });

        if (! $complaint) {
            throw new ComplaintNotFoundException();
        }

        return $complaint;
    }

    /**
     * Create a new complaint.
     *
     * Creates a new complaint within a database transaction to ensure data integrity.
     *
     * @param  array<string, mixed>  $data  Complaint data including user_id, subject, description, etc.
     * @return Complaint The created complaint with relationships loaded
     */
    public function create(array $data): Complaint
    {
        return DB::transaction(function () use ($data) {
            // Convert complaintable_type from API format ('Trip', 'Driver', 'User') to Laravel format
            if (isset($data['complaintable_type']) && $data['complaintable_type']) {
                $data['complaintable_type'] = match ($data['complaintable_type']) {
                    'Trip' => \App\Models\Trip::class,
                    'Driver' => \App\Models\Driver::class,
                    'User' => \App\Models\User::class,
                    default => $data['complaintable_type'], // Keep as-is if already full class name
                };
            }

            $complaint = Complaint::create($data);
            $complaint->load(['user', 'resolver', 'complaintable']);

            // Clear cache
            $this->clearComplaintCache($complaint->id, $complaint->user_id);

            return $complaint;
        });
    }

    /**
     * Update an existing complaint.
     *
     * Updates complaint data within a database transaction and reloads relationships.
     *
     * @param  Complaint  $complaint  The complaint to update
     * @param  array<string, mixed>  $data  Updated complaint data
     * @return Complaint The updated complaint with relationships loaded
     */
    public function update(Complaint $complaint, array $data): Complaint
    {
        return DB::transaction(function () use ($complaint, $data) {
            $complaint->update($data);
            $complaint->load(['user', 'resolver', 'complaintable']);

            // Clear cache
            $this->clearComplaintCache($complaint->id, $complaint->user_id);

            return $complaint;
        });
    }

    /**
     * Resolve a complaint.
     *
     * @param  Complaint  $complaint  The complaint to resolve
     * @param  User  $resolver  The user resolving the complaint (SuperAdmin)
     * @param  string|null  $notes  Optional resolution notes
     * @return Complaint The resolved complaint with relationships loaded
     *
     * @throws ComplaintStateException
     */
    public function resolve(Complaint $complaint, User $resolver, ?string $notes = null): Complaint
    {
        if (! $complaint->canBeResolved()) {
            throw new ComplaintStateException(trans('messages.complaint_already_resolved'));
        }

        if (! $complaint->userCanResolve($resolver)) {
            $until = $complaint->platformResolveAvailableAt();
            $waitingOnPlatformCooldown = $resolver->isSuperAdmin()
                && $until !== null
                && now()->lessThan($until);
            throw new ComplaintStateException(
                $waitingOnPlatformCooldown
                    ? trans('messages.complaint_platform_resolve_after_org_window')
                    : trans('messages.complaint_cannot_be_resolved')
            );
        }

        return DB::transaction(function () use ($complaint, $resolver, $notes) {
            $complaint->update([
                'status' => Status::Resolved,
                'resolved_at' => now(),
                'resolved_by' => $resolver->id,
                'resolution_notes' => $notes,
            ]);

            $complaint->load(['user', 'resolver', 'complaintable']);

            // Clear cache
            $this->clearComplaintCache($complaint->id, $complaint->user_id);

            return $complaint;
        });
    }

    /**
     * Delete a complaint.
     *
     * Permanently deletes a complaint from the database within a transaction.
     *
     * @param  Complaint  $complaint  The complaint to delete
     * @return bool True if deletion was successful
     */
    public function delete(Complaint $complaint): bool
    {
        return DB::transaction(function () use ($complaint) {
            $complaintId = $complaint->id;
            $userId = $complaint->user_id;

            $deleted = $complaint->delete();

            // Clear cache after deletion
            if ($deleted) {
                $this->clearComplaintCache($complaintId, $userId);
            }

            return $deleted;
        });
    }

    /**
     * Apply filters to the query.
     *
     * @param  \Illuminate\Database\Eloquent\Builder  $query
     */
    private function applyFilters($query): void
    {
        // Filter by status (exact match)
        $this->applyExactFilter($query, 'status');

        // Filter by user_id (exact match)
        $this->applyExactFilter($query, 'user_id');

        // Filter by complaintable_type (exact match)
        $this->applyExactFilter($query, 'complaintable_type');

        // Filter by subject (LIKE search)
        $this->applyLikeFilter($query, 'subject');
    }

    /**
     * Generate cache key for complaint with full relationships.
     */
    protected function complaintFullKey(int $complaintId): string
    {
        return "complaint:{$complaintId}:full";
    }

    /**
     * Generate cache key for user complaints list.
     */
    protected function userComplaintsKey(int $userId): string
    {
        return "complaints:user:{$userId}";
    }

    /**
     * Clear all cache related to a complaint.
     */
    protected function clearComplaintCache(int $complaintId, ?int $userId = null): void
    {
        // Clear complaint-specific cache
        Cache::forget($this->complaintFullKey($complaintId));

        // Clear user's complaint list cache
        if ($userId) {
            Cache::forget($this->userComplaintsKey($userId));
        }
    }
}

