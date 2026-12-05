<?php

namespace App\Enums\Document;

enum Type: string
{
    case DriversLicense = 'drivers_license';
    case VehicleRegistration = 'vehicle_registration';
    case InsuranceCertificate = 'insurance_certificate';
    case BackgroundCheck = 'background_check';
    case DrugTest = 'drug_test';
    case VehicleInspection = 'vehicle_inspection';
    case ProfilePhoto = 'profile_photo';
    case VehiclePhoto = 'vehicle_photo';
    case BankStatement = 'bank_statement';
    case TaxDocument = 'tax_document';
    case IdentityProof = 'identity_proof';
    case AddressProof = 'address_proof';
    case MedicalCertificate = 'medical_certificate';
    case CommercialLicense = 'commercial_license';
    case VehiclePermit = 'vehicle_permit';
    case Passport = 'passport';
    case ResidencePermit = 'residence_permit';
    case Other = 'other';
}
