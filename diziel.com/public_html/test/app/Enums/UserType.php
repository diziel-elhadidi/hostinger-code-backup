<?php

namespace App\Enums;

/**
 * User type enumeration.
 *
 * Defines the different types of users in the system:
 * - User: Regular application user
 * - Driver: Driver who can provide services
 * - SuperAdmin: System administrator with full access
 */
enum UserType: string
{
    case User = 'user';
    case Driver = 'driver';
    case SuperAdmin = 'superAdmin';
}
