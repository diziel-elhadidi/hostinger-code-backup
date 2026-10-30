<?php

namespace App\Notifications;

use App\Models\User;
use Illuminate\Notifications\Notification;

class EmployeeCreatedNotification extends Notification
{
    public function __construct(
        private readonly User   $newUser,
        private readonly string $roleName,
        private readonly User   $createdBy,
    ) {}

    public function via(): array
    {
        return ['database'];
    }

    public function toDatabase(): array
    {
        return [
            'type'           => 'employee_created',
            'user_id'        => $this->newUser->id,
            'user_name'      => $this->newUser->name,
            'user_email'     => $this->newUser->email,
            'role_name'      => $this->roleName,
            'created_by_id'  => $this->createdBy->id,
            'created_by_name'=> $this->createdBy->name,
        ];
    }
}
