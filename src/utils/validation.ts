import { JewelleryCustomFieldValues, MetalType } from '../types';

export const METAL_PURITIES: Record<MetalType, readonly string[]> = {
  Gold: ['24K', '22K', '21K', '20K', '18K', '14K', '10K', '9K', 'Traditional'],
  Silver: ['Silver 999', 'Silver 925'],
  Platinum: ['Platinum 950'],
  Palladium: ['Palladium 950'],
};

export const VALID_METAL_TYPES: readonly MetalType[] = [
  'Gold',
  'Silver',
  'Platinum',
  'Palladium',
];

export function isValidMetalType(value: unknown): value is MetalType {
  return (
    typeof value === 'string' &&
    VALID_METAL_TYPES.includes(value as MetalType)
  );
}

export function isPurityValidForMetal(
  metalType: string,
  purity: string,
): boolean {
  if (!isValidMetalType(metalType)) {
    return false;
  }
  const normalizedPurity = purity.trim();
  return METAL_PURITIES[metalType].includes(normalizedPurity);
}

/**
 * Validates jewellery custom fields when `isJewellery` is enabled.
 * Returns an error message string if invalid, or `null` if valid.
 */
export function validateJewelleryCustomFields(
  fields: JewelleryCustomFieldValues,
): string | null {
  if (fields.isJewellery !== true) {
    return null;
  }

  const netWeight = Number(fields.netWeightGrams ?? 0);
  if (!Number.isFinite(netWeight) || netWeight <= 0) {
    return 'Net Metal Weight (g) must be greater than 0 when Jewellery Pricing is enabled.';
  }

  const metalType = (fields.metalType ?? '').trim();
  if (!isValidMetalType(metalType)) {
    return `Metal Type is required and must be one of: ${VALID_METAL_TYPES.join(', ')}.`;
  }

  const purity = (fields.goldPurity ?? '').trim();
  if (!purity) {
    return `Purity / Karat is required for ${metalType}.`;
  }

  if (!isPurityValidForMetal(metalType, purity)) {
    return `Purity "${purity}" does not match Metal Type "${metalType}". Valid options: ${METAL_PURITIES[metalType].join(', ')}.`;
  }

  if (
    fields.stoneValue !== undefined &&
    fields.stoneValue !== null &&
    Number(fields.stoneValue) < 0
  ) {
    return 'Stone / Diamond Value cannot be negative.';
  }

  if (
    fields.customMakingCharge !== undefined &&
    fields.customMakingCharge !== null &&
    Number(fields.customMakingCharge) < 0
  ) {
    return 'Custom Making Charge cannot be negative.';
  }

  if (
    fields.wastagePercent !== undefined &&
    fields.wastagePercent !== null &&
    Number(fields.wastagePercent) < 0
  ) {
    return 'Wastage / VA (%) cannot be negative.';
  }

  return null;
}
