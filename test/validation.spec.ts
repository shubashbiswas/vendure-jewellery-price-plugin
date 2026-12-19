import { describe, expect, it } from 'vitest';
import {
  isPurityValidForMetal,
  validateJewelleryCustomFields,
} from '../src/utils/validation';

describe('jewellery custom field validation', () => {
  it('ignores metal fields when isJewellery is false or unset', () => {
    expect(
      validateJewelleryCustomFields({
        isJewellery: false,
        metalType: 'Gold',
        goldPurity: 'Silver 925',
        netWeightGrams: 12,
      }),
    ).toBeNull();
    expect(
      validateJewelleryCustomFields({
        netWeightGrams: 5,
      }),
    ).toBeNull();
  });

  it('accepts valid metal and purity combinations', () => {
    expect(isPurityValidForMetal('Gold', '22K')).toBe(true);
    expect(isPurityValidForMetal('Silver', 'Silver 925')).toBe(true);
    expect(isPurityValidForMetal('Platinum', 'Platinum 950')).toBe(true);
    expect(isPurityValidForMetal('Palladium', 'Palladium 950')).toBe(true);

    expect(
      validateJewelleryCustomFields({
        isJewellery: true,
        metalType: 'Gold',
        goldPurity: '22K',
        netWeightGrams: 11.664,
        stoneValue: 0,
      }),
    ).toBeNull();
  });

  it('rejects mismatched metal and purity combinations', () => {
    expect(isPurityValidForMetal('Gold', 'Silver 925')).toBe(false);
    expect(isPurityValidForMetal('Silver', '22K')).toBe(false);
    expect(isPurityValidForMetal('Platinum', '18K')).toBe(false);

    const err = validateJewelleryCustomFields({
      isJewellery: true,
      metalType: 'Gold',
      goldPurity: 'Silver 925',
      netWeightGrams: 5,
    });
    expect(err).toContain('does not match Metal Type "Gold"');
  });

  it('requires positive netWeightGrams when isJewellery is true', () => {
    expect(
      validateJewelleryCustomFields({
        isJewellery: true,
        metalType: 'Gold',
        goldPurity: '22K',
        netWeightGrams: 0,
      }),
    ).toContain('greater than 0');
  });

  it('rejects negative stoneValue, customMakingCharge, or wastagePercent', () => {
    expect(
      validateJewelleryCustomFields({
        isJewellery: true,
        metalType: 'Gold',
        goldPurity: '22K',
        netWeightGrams: 4,
        stoneValue: -10,
      }),
    ).toContain('Stone / Diamond Value');
    expect(
      validateJewelleryCustomFields({
        isJewellery: true,
        metalType: 'Gold',
        goldPurity: '22K',
        netWeightGrams: 4,
        customMakingCharge: -1,
      }),
    ).toContain('Custom Making Charge');
    expect(
      validateJewelleryCustomFields({
        isJewellery: true,
        metalType: 'Gold',
        goldPurity: '22K',
        netWeightGrams: 4,
        wastagePercent: -2,
      }),
    ).toContain('Wastage / VA (%)');
  });
});
