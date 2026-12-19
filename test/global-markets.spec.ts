import { describe, expect, it } from 'vitest';
import { getPresetConfig } from '../src/constants';
import {
  computeJewelleryPriceBreakdown,
  convertWeightToGrams,
  detectMetalType,
  ratePer10GramsToGram,
  ratePerGramTo10Grams,
  ratePerGramToTroyOz,
  ratePerTroyOzToGram,
} from '../src/utils/pricing-math';

describe('India & Global market presets', () => {
  it('configures BD, IN, and GLOBAL presets properly', () => {
    const bd = getPresetConfig('BD');
    expect(bd.currencyCode).toBe('BDT');
    expect(bd.quoteUnit).toBe('bhori');
    expect(bd.govtVatRate).toBe(5);
    expect(bd.vatPricingMode).toBe('inclusive');

    const ind = getPresetConfig('IN');
    expect(ind.currencyCode).toBe('INR');
    expect(ind.currencySymbol).toBe('₹');
    expect(ind.quoteUnit).toBe('ten_gram');
    expect(ind.govtVatRate).toBe(3);
    expect(ind.vatPricingMode).toBe('exclusive');

    const pk = getPresetConfig('PK');
    expect(pk.currencyCode).toBe('PKR');
    expect(pk.quoteUnit).toBe('tola');
    expect(pk.rateSourceLabel).toBe('APGJSA');

    const np = getPresetConfig('NP');
    expect(np.currencyCode).toBe('NPR');
    expect(np.quoteUnit).toBe('tola');
    expect(np.rateSourceLabel).toBe('FENEGOSIDA');

    const lk = getPresetConfig('LK');
    expect(lk.currencyCode).toBe('LKR');
    expect(lk.quoteUnit).toBe('poun');
    expect(lk.rateSourceLabel).toBe('NGJA');

    const global = getPresetConfig('GLOBAL');
    expect(global.currencyCode).toBe('USD');
    expect(global.quoteUnit).toBe('troy_oz');
    expect(global.defaultRates.some((r) => r.metalType === 'Palladium')).toBe(
      true,
    );
  });
});

describe('Global weight & rate conversions', () => {
  it('converts global and Indian weight units to grams', () => {
    expect(convertWeightToGrams(1, 'ten_gram')).toBe(10);
    expect(convertWeightToGrams(1, 'tola')).toBeCloseTo(11.6638, 4);
    expect(convertWeightToGrams(1, 'poun')).toBe(8);
    expect(convertWeightToGrams(1, 'troy_oz')).toBeCloseTo(31.1035, 4);
    expect(convertWeightToGrams(1, 'dwt')).toBeCloseTo(1.5552, 4);
    expect(convertWeightToGrams(2.5, 'carat')).toBe(0.5);
  });

  it('converts 10g and Troy Oz rates round-trip', () => {
    expect(ratePerGramTo10Grams(7330)).toBe(73300);
    expect(ratePer10GramsToGram(73300)).toBe(7330);

    const ozRate = ratePerGramToTroyOz(85);
    expect(ozRate).toBeCloseTo(2643.8, 1);
    expect(ratePerTroyOzToGram(ozRate)).toBeCloseTo(85, 2);
  });

  it('detects Palladium', () => {
    expect(detectMetalType('Palladium', '950', 'Band')).toBe('Palladium');
    expect(detectMetalType(null, 'Palladium 950', 'Ring')).toBe('Palladium');
  });
});

describe('India wastage (VA) and split GST pricing', () => {
  it('calculates wastage % and split GST (3% metal/wastage/stone, 5% making charge)', () => {
    const result = computeJewelleryPriceBreakdown({
      currencyCode: 'INR',
      metalType: 'Gold',
      purity: '22K',
      netWeightGrams: 10,
      ratePerGram: 7000,
      wastagePercent: 8,
      makingChargeType: 'percentage',
      makingChargeValue: 10,
      stoneValue: 5000,
      enableGovtVat: true,
      govtVatRate: 3,
      enableSplitTax: true,
      makingChargeTaxRate: 5,
      vatPricingMode: 'inclusive',
    });

    expect(result).not.toBeNull();
    expect(result!.currencyCode).toBe('INR');
    // Metal = 70000, Wastage (8%) = 5600, Making (10%) = 7000, Stone = 5000
    expect(result!.metalValue).toBe(70000);
    expect(result!.wastageValue).toBe(5600);
    expect(result!.makingCharge).toBe(7000);
    expect(result!.stoneValue).toBe(5000);
    expect(result!.subtotal).toBe(87600);

    // Split GST:
    // Goods (70000 + 5600 + 5000 = 80600) * 3% = 2418
    // Making (7000) * 5% = 350
    // Total GST = 2768
    expect(result!.metalTaxAmount).toBe(2418);
    expect(result!.makingChargeTaxAmount).toBe(350);
    expect(result!.vatAmount).toBe(2768);
    expect(result!.totalPrice).toBe(90368);
    expect(result!.ratePer10Grams).toBe(70000);
  });
});
