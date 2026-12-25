import { describe, expect, it } from 'vitest';
import {
  computeJewelleryPriceBreakdown,
  convertBanglaUnitsToGrams,
  detectMetalType,
  gramsToBhori,
  ratePerBhoriToGram,
  ratePerGramToBhori,
} from '../src/utils/pricing-math';

describe('Bengali weight & rate conversions (BAJUS)', () => {
  it('converts 1 Bhori to 11.664 grams', () => {
    expect(convertBanglaUnitsToGrams({ bhori: 1 })).toBe(11.664);
  });

  it('converts 1 Bhori, 4 Ana, 2 Rotti, 10 Points using 960 Points/Bhori BAJUS standard', () => {
    // 1*11.664 + 4*0.729 + 2*0.1215 + 10*0.01215 = 14.9445 -> rounded 14.945 (10 points = 1 rotti)
    expect(
      convertBanglaUnitsToGrams({ bhori: 1, ana: 4, rotti: 2, point: 10 }),
    ).toBe(14.945);
  });

  it('converts 960 Points and 96 Rotti to exactly 1 Bhori (11.664 grams)', () => {
    expect(convertBanglaUnitsToGrams({ point: 960 })).toBe(11.664);
    expect(convertBanglaUnitsToGrams({ rotti: 96 })).toBe(11.664);
    expect(convertBanglaUnitsToGrams({ point: 10 })).toBe(
      convertBanglaUnitsToGrams({ rotti: 1 }),
    );
  });

  it('rejects negative weight units', () => {
    expect(() => convertBanglaUnitsToGrams({ bhori: -1 })).toThrow(
      'non-negative',
    );
  });

  it('converts grams to bhori accurately', () => {
    expect(gramsToBhori(11.664)).toBe(1);
    expect(gramsToBhori(23.328)).toBe(2);
  });

  it('converts rate per gram <-> rate per bhori', () => {
    expect(ratePerGramToBhori(20350)).toBe(237362);
    expect(ratePerBhoriToGram(237362)).toBeCloseTo(20350, 1);
  });

  it('uses exact half-up scaled decimal rounding without IEEE-754 drift', () => {
    // 10 * 100.5 = 1005 exact; 10 * 100.05 = 1000.5 -> half-up rounds to 1001
    const res = computeJewelleryPriceBreakdown({
      metalType: 'Gold',
      purity: '22K',
      netWeightGrams: 10,
      ratePerGram: 100.05,
      makingChargeType: 'percentage',
      makingChargeValue: 0,
      enableGovtVat: false,
      govtVatRate: 0,
      vatPricingMode: 'exclusive',
    });
    expect(res!.metalValue).toBe(1001);
    expect(res!.totalPrice).toBe(1001);
    expect(res!.totalPriceMinorUnits).toBe(100100);
  });
});

describe('detectMetalType', () => {
  it('detects explicit metal types', () => {
    expect(detectMetalType('Silver', '22K', 'Ring')).toBe('Silver');
    expect(detectMetalType('Platinum', '22K', 'Band')).toBe('Platinum');
    expect(detectMetalType('Gold', '22K', 'Necklace')).toBe('Gold');
  });

  it('infers metal type from purity or variant name when omitted', () => {
    expect(detectMetalType(null, 'Silver 925', 'Chain')).toBe('Silver');
    expect(detectMetalType(null, 'Platinum 950', 'Ring')).toBe('Platinum');
    expect(detectMetalType(null, '22K', 'Gold Bangle')).toBe('Gold');
    expect(detectMetalType(null, null, 'Antique Silver Anklet')).toBe('Silver');
  });
});

describe('computeJewelleryPriceBreakdown', () => {
  it('computes 22K gold price with percentage making charge and inclusive 5% VAT', () => {
    const result = computeJewelleryPriceBreakdown({
      productVariantId: 'var-55',
      metalType: 'Gold',
      purity: '22K',
      netWeightGrams: 11.664,
      ratePerGram: 20350,
      makingChargeType: 'percentage',
      makingChargeValue: 12,
      stoneValue: 0,
      enableGovtVat: true,
      govtVatRate: 5,
      vatPricingMode: 'inclusive',
    });

    expect(result).not.toBeNull();
    // Metal value = 11.664 * 20350 = 237362.4 -> 237362
    expect(result!.metalValue).toBe(237362);
    // Making charge = 12% of 237362.4 = 28483.488 -> 28483
    expect(result!.makingCharge).toBe(28483);
    // Subtotal = 265845.888 -> 265846
    expect(result!.subtotal).toBe(265846);
    // VAT 5% = 13292.2944 -> 13292
    expect(result!.vatAmount).toBe(13292);
    // Total inclusive = 279138
    expect(result!.totalPrice).toBe(279138);
    expect(result!.totalPriceMinorUnits).toBe(27913800);
    expect(result!.priceIncludesTax).toBe(true);
  });

  it('supports fixed_per_gram making charge mode', () => {
    const result = computeJewelleryPriceBreakdown({
      metalType: 'Gold',
      purity: '21K',
      netWeightGrams: 10,
      ratePerGram: 12000,
      makingChargeType: 'fixed_per_gram',
      makingChargeValue: 1000,
      enableGovtVat: true,
      govtVatRate: 5,
      vatPricingMode: 'exclusive',
    });

    expect(result).not.toBeNull();
    expect(result!.metalValue).toBe(120000);
    expect(result!.makingCharge).toBe(10000);
    expect(result!.subtotal).toBe(130000);
    expect(result!.vatAmount).toBe(6500);
    expect(result!.totalPrice).toBe(130000); // exclusive
    expect(result!.priceIncludesTax).toBe(false);
  });

  it('supports fixed_per_bhori making charge mode', () => {
    const result = computeJewelleryPriceBreakdown({
      metalType: 'Gold',
      purity: '18K',
      netWeightGrams: 11.664,
      ratePerGram: 10000,
      makingChargeType: 'fixed_per_bhori',
      makingChargeValue: 15000,
      enableGovtVat: false,
      govtVatRate: 5,
      vatPricingMode: 'inclusive',
    });

    expect(result).not.toBeNull();
    expect(result!.metalValue).toBe(116640);
    expect(result!.makingCharge).toBe(15000);
    expect(result!.vatRate).toBe(0);
    expect(result!.vatAmount).toBe(0);
    expect(result!.totalPrice).toBe(131640);
  });

  it('applies per-product customMakingCharge override and includes stoneValue', () => {
    const result = computeJewelleryPriceBreakdown({
      metalType: 'Gold',
      purity: '22K',
      netWeightGrams: 5,
      ratePerGram: 12000,
      makingChargeType: 'percentage',
      makingChargeValue: 12,
      customMakingCharge: 9500,
      stoneValue: 25000,
      enableGovtVat: true,
      govtVatRate: 5,
      vatPricingMode: 'inclusive',
    });

    expect(result).not.toBeNull();
    expect(result!.metalValue).toBe(60000);
    expect(result!.makingCharge).toBe(9500);
    expect(result!.stoneValue).toBe(25000);
    expect(result!.subtotal).toBe(94500);
    expect(result!.vatAmount).toBe(4725);
    expect(result!.totalPrice).toBe(99225);
  });

  it('returns null for non-positive weight or rate (non-jewellery fallback)', () => {
    expect(
      computeJewelleryPriceBreakdown({
        metalType: 'Gold',
        purity: '22K',
        netWeightGrams: 0,
        ratePerGram: 12000,
        makingChargeType: 'percentage',
        makingChargeValue: 12,
        enableGovtVat: true,
        govtVatRate: 5,
        vatPricingMode: 'inclusive',
      }),
    ).toBeNull();

    expect(
      computeJewelleryPriceBreakdown({
        metalType: 'Gold',
        purity: '22K',
        netWeightGrams: 5,
        ratePerGram: 0,
        makingChargeType: 'percentage',
        makingChargeValue: 12,
        enableGovtVat: true,
        govtVatRate: 5,
        vatPricingMode: 'inclusive',
      }),
    ).toBeNull();
  });
});
