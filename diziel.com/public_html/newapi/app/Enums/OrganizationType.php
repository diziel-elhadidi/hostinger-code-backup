<?php

namespace App\Enums;

/**
 * Organization type enumeration.
 *
 * Defines the different types of organizations in the system:
 * - Company: شركة
 * - Contractor: مقاول
 * - Factory: مصنع
 * - Owner: مالك
 * - Establishment: مؤسسة
 * - Warehouse: مخزن
 * - Agent: وكيل
 */
enum OrganizationType: string
{
    case Company = 'company';
    case Contractor = 'contractor';
    case Factory = 'factory';
    case Owner = 'owner';
    case Establishment = 'establishment';
    case Warehouse = 'warehouse';
    case Agent = 'agent';

    /** Types requiring commercial_register + tax_card (شركة، مصنع، مؤسسة). */
    public static function typesRequiringCommercialAndTax(): array
    {
        return [self::Company, self::Establishment, self::Factory];
    }

    /** Types requiring id_card_image + utility_receipt (مقاول). */
    public static function typesRequiringIdAndUtility(): array
    {
        return [self::Contractor];
    }

    /**
     * Required file keys for a given type.
     *
     * @return list<string> e.g. ['commercial_register', 'tax_card'] or ['id_card_image', 'utility_receipt']
     */
    public static function requiredFilesFor(?string $type): array
    {
        if (! $type) {
            return [];
        }
        $values = array_map(fn ($c) => $c->value, self::cases());
        if (! in_array($type, $values, true)) {
            return [];
        }
        $enum = self::from($type);
        if (in_array($enum, self::typesRequiringCommercialAndTax(), true)) {
            return ['commercial_register', 'tax_card'];
        }
        if (in_array($enum, self::typesRequiringIdAndUtility(), true)) {
            return ['id_card_image', 'utility_receipt'];
        }

        return [];
    }

    /** @deprecated Use typesRequiringCommercialAndTax */
    public static function typesRequiringTaxCard(): array
    {
        return self::typesRequiringCommercialAndTax();
    }

    public function requiresTaxCard(): bool
    {
        return in_array($this, self::typesRequiringCommercialAndTax(), true);
    }

    public function label(): string
    {
        return match ($this) {
            self::Company => 'شركة',
            self::Contractor => 'مقاول',
            self::Factory => 'مصنع',
            self::Owner => 'مالك',
            self::Establishment => 'مؤسسة',
            self::Warehouse => 'مخزن',
            self::Agent => 'وكيل',
        };
    }
}
