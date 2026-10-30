<?php

namespace App\Enums\Document;

enum Category: string
{
    case Identity = 'identity';
    case License = 'license';
    case Vehicle = 'vehicle';
    case Insurance = 'insurance';
    case Financial = 'financial';
    case Legal = 'legal';
    case Medical = 'medical';
    case Photo = 'photo';
    case Other = 'other';
}
