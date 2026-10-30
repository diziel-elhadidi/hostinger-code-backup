<?php

namespace App\Enums\Rating;

enum Aspect: string
{
    case Punctuality = 'punctuality';
    case Service = 'service';
    case Cleanliness = 'cleanliness';
    case Communication = 'communication';
    case Safety = 'safety';
    case Courtesy = 'courtesy';
}

