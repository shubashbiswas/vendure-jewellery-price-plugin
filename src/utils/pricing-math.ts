import { WEIGHT_CONSTANTS } from '../constants';
import {
  BengaliWeightInput,
  JewelleryPriceBreakdown,
  MakingChargeType,
  MetalType,
  VatPricingMode,
  WeightUnit,
} from '../types';

/**
 * Convert traditional Bengali weight units (Bhori, Ana, Rotti, Point) into decimal grams.
 * Matches BAJUS standard & reference `Metal_Prices_BAJUS_Rates::convert_bangla_units_to_grams`.
 */
export function convertBanglaUnitsToGrams(input: BengaliWeightInput): number {
  const bhori = Number(input.bhori ?? 0);
  const ana = Number(input.ana ?? 0);
  const rotti = Number(input.rotti ?? 0);
  const point = Number(input.point ?? 0);

  if (bhori < 0 || ana < 0 || rotti < 0 || point < 0) {
    throw new Error('Weight units must be non-negative numbers.');
  }

  const grams =
    bhori * WEIGHT_CONSTANTS.BHORI_TO_GRAM +
    ana * WEIGHT_CONSTANTS.ANA_TO_GRAM +
    rotti * WEIGHT_CONSTANTS.ROTTI_TO_GRAM +
    point * WEIGHT_CONSTANTS.POINT_TO_GRAM;

  return Math.round(grams * 1000) / 1000;
}

/**
 * Convert any supported regional or global weight unit into decimal grams.
 */
export function convertWeightToGrams(value: number, unit: WeightUnit): number {
  const v = Number(value);
  if (!Number.isFinite(v) || v < 0) {
    throw new Error('Weight value must be a non-negative number.');
  }

  let factor: number;
  switch (unit) {
    case 'gram':
      factor = 1;
      break;
    case 'ten_gram':
      factor = WEIGHT_CONSTANTS.TEN_GRAMS;
      break;
    case 'bhori':
      factor = WEIGHT_CONSTANTS.BHORI_TO_GRAM;
      break;
    case 'tola':
      factor = WEIGHT_CONSTANTS.TOLA_TO_GRAM;
      break;
    case 'poun':
      factor = WEIGHT_CONSTANTS.POUN_TO_GRAM;
      break;
    case 'troy_oz':
      factor = WEIGHT_CONSTANTS.TROY_OZ_TO_GRAM;
      break;
    case 'dwt':
      factor = WEIGHT_CONSTANTS.DWT_TO_GRAM;
      break;
    case 'carat':
      factor = WEIGHT_CONSTANTS.CARAT_TO_GRAM;
      break;
    default:
      throw new Error(`Unsupported weight unit: ${String(unit)}`);
  }

  return Math.round(v * factor * 10000) / 10000;
}

/**
 * Convert grams to Bhori (rounded to 4 decimal places).
 */
export function gramsToBhori(grams: number): number {
  return Math.round((grams / WEIGHT_CONSTANTS.BHORI_TO_GRAM) * 10000) / 10000;
}

/**
 * Convert price per gram to price per Bhori (rounded to nearest whole currency unit).
 */
export function ratePerGramToBhori(ratePerGram: number): number {
  return Math.round(ratePerGram * WEIGHT_CONSTANTS.BHORI_TO_GRAM);
}

/**
 * Convert price per Bhori to price per gram (rounded to 4 decimal places for precision).
 */
export function ratePerBhoriToGram(ratePerBhori: number): number {
  return (
    Math.round((ratePerBhori / WEIGHT_CONSTANTS.BHORI_TO_GRAM) * 10000) / 10000
  );
}

/**
 * Convert price per gram to price per 10 grams (India IBJA/retail standard).
 */
export function ratePerGramTo10Grams(ratePerGram: number): number {
  return Math.round(ratePerGram * WEIGHT_CONSTANTS.TEN_GRAMS);
}

/**
 * Convert price per 10 grams to price per gram.
 */
export function ratePer10GramsToGram(ratePer10Grams: number): number {
  return Math.round((ratePer10Grams / WEIGHT_CONSTANTS.TEN_GRAMS) * 10000) / 10000;
}

/**
 * Convert price per gram to price per Troy Ounce (Global bullion standard).
 */
export function ratePerGramToTroyOz(ratePerGram: number): number {
  return Math.round(ratePerGram * WEIGHT_CONSTANTS.TROY_OZ_TO_GRAM * 100) / 100;
}

/**
 * Convert price per Troy Ounce to price per gram.
 */
export function ratePerTroyOzToGram(ratePerTroyOz: number): number {
  return (
    Math.round((ratePerTroyOz / WEIGHT_CONSTANTS.TROY_OZ_TO_GRAM) * 10000) / 10000
  );
}

/**
 * Detect metal type from explicit field, purity string, or variant name.
 */
export function detectMetalType(
  explicitMetalType?: string | null,
  purity?: string | null,
  variantName?: string | null,
): MetalType {
  if (explicitMetalType) {
    const normalized = explicitMetalType.toLowerCase();
    if (normalized.includes('silver')) return 'Silver';
    if (normalized.includes('platinum')) return 'Platinum';
    if (normalized.includes('palladium')) return 'Palladium';
    if (normalized.includes('gold')) return 'Gold';
  }

  const combined = `${purity ?? ''} ${variantName ?? ''}`.toLowerCase();
  if (combined.includes('silver')) return 'Silver';
  if (combined.includes('platinum')) return 'Platinum';
  if (combined.includes('palladium')) return 'Palladium';
  return 'Gold';
}

export interface ComputeBreakdownParams {
  productVariantId?: string;
  currencyCode?: string;
  metalType: MetalType;
  purity: string;
  netWeightGrams: number;
  ratePerGram: number;
  makingChargeType: MakingChargeType;
  makingChargeValue: number;
  /** Optional wastage / Value Addition (%) applied to metal value (India retail standard). */
  wastagePercent?: number | null;
  /** Optional product-level fixed making charge override (major currency units). */
  customMakingCharge?: number | null;
  /** Optional gemstone / diamond valuation (major currency units). */
  stoneValue?: number | null;
  enableGovtVat: boolean;
  govtVatRate: number;
  /** Optional split tax (e.g. India GST: 3% on metal/stone, 5% on making charge). */
  enableSplitTax?: boolean;
  makingChargeTaxRate?: number;
  vatPricingMode: VatPricingMode;
  minorUnitFactor?: number;
  effectiveDate?: string | null;
  circularNote?: string | null;
}

/**
 * Pure multi-region jewellery price calculation engine (BD / IN / GLOBAL).
 * Formula:
 *   Metal Value   = Net Weight (g) × Live Rate per Gram
 *   Wastage (VA)  = Metal Value × (Wastage % / 100)
 *   Making Charge = Custom Override | (% of Metal Value) | (Weight × Rate/g) | (Bhori × Rate/Bhori)
 *   Subtotal      = Metal Value + Wastage + Making Charge + Stone Value
 *   Tax (flat)    = Subtotal × (Tax Rate / 100)
 *   Tax (split)   = (Metal + Wastage + Stone) × (Tax Rate / 100) + Making × (Making Tax Rate / 100)
 *   Total Price   = Inclusive ? round(Subtotal + Tax) : round(Subtotal)
 */
export function computeJewelleryPriceBreakdown(
  params: ComputeBreakdownParams,
): JewelleryPriceBreakdown | null {
  const netWeightGrams = Number(params.netWeightGrams);
  const ratePerGram = Number(params.ratePerGram);

  if (!Number.isFinite(netWeightGrams) || netWeightGrams <= 0) {
    return null;
  }
  if (!Number.isFinite(ratePerGram) || ratePerGram <= 0) {
    return null;
  }

  const minorUnitFactor = params.minorUnitFactor ?? 100;
  const currencyCode = params.currencyCode ?? 'BDT';
  const ratePerBhori = ratePerGramToBhori(ratePerGram);
  const ratePer10Grams = ratePerGramTo10Grams(ratePerGram);
  const ratePerTroyOz = ratePerGramToTroyOz(ratePerGram);
  const metalValueRaw = netWeightGrams * ratePerGram;

  // Wastage / VA (%)
  const wastagePercent = Math.max(0, Number(params.wastagePercent ?? 0));
  const wastageValueRaw = (metalValueRaw * wastagePercent) / 100;

  // Making charge
  let makingChargeRaw: number;
  if (
    params.customMakingCharge !== undefined &&
    params.customMakingCharge !== null &&
    Number(params.customMakingCharge) > 0
  ) {
    makingChargeRaw = Number(params.customMakingCharge);
  } else {
    const val = Number(params.makingChargeValue ?? 0);
    switch (params.makingChargeType) {
      case 'fixed_per_gram':
        makingChargeRaw = netWeightGrams * val;
        break;
      case 'fixed_per_bhori':
        makingChargeRaw =
          (netWeightGrams / WEIGHT_CONSTANTS.BHORI_TO_GRAM) * val;
        break;
      case 'percentage':
      default:
        makingChargeRaw = (metalValueRaw * val) / 100;
        break;
    }
  }

  const stoneValueRaw = Math.max(0, Number(params.stoneValue ?? 0));
  const subtotalRaw =
    metalValueRaw + wastageValueRaw + makingChargeRaw + stoneValueRaw;

  // Tax calculation (supports flat BD NBR VAT / Global VAT & split India GST)
  const enableTax = Boolean(params.enableGovtVat);
  const vatRate = enableTax ? Number(params.govtVatRate ?? 0) : 0;
  const splitTax = enableTax && Boolean(params.enableSplitTax);
  const makingChargeTaxRate = splitTax
    ? Number(params.makingChargeTaxRate ?? 0)
    : vatRate;

  let metalTaxAmountRaw = 0;
  let makingChargeTaxAmountRaw = 0;
  let vatAmountRaw = 0;

  if (enableTax) {
    if (splitTax) {
      const taxableGoodsRaw = metalValueRaw + wastageValueRaw + stoneValueRaw;
      metalTaxAmountRaw = (taxableGoodsRaw * vatRate) / 100;
      makingChargeTaxAmountRaw = (makingChargeRaw * makingChargeTaxRate) / 100;
      vatAmountRaw = metalTaxAmountRaw + makingChargeTaxAmountRaw;
    } else {
      vatAmountRaw = (subtotalRaw * vatRate) / 100;
      metalTaxAmountRaw = vatAmountRaw;
      makingChargeTaxAmountRaw = 0;
    }
  }

  const isInclusive = params.vatPricingMode === 'inclusive';
  const totalPrice = isInclusive
    ? Math.round(subtotalRaw + vatAmountRaw)
    : Math.round(subtotalRaw);

  return {
    productVariantId: params.productVariantId,
    currencyCode,
    metalType: params.metalType,
    purity: params.purity,
    netWeightGrams,
    ratePerGram,
    ratePer10Grams,
    ratePerBhori,
    ratePerTroyOz,
    metalValue: Math.round(metalValueRaw),
    wastagePercent,
    wastageValue: Math.round(wastageValueRaw),
    makingCharge: Math.round(makingChargeRaw),
    stoneValue: Math.round(stoneValueRaw),
    subtotal: Math.round(subtotalRaw),
    vatRate,
    metalTaxAmount: Math.round(metalTaxAmountRaw),
    makingChargeTaxRate,
    makingChargeTaxAmount: Math.round(makingChargeTaxAmountRaw),
    vatAmount: Math.round(vatAmountRaw),
    vatMode: params.vatPricingMode,
    totalPrice,
    totalPriceMinorUnits: Math.round(totalPrice * minorUnitFactor),
    priceIncludesTax: isInclusive,
    effectiveDate: params.effectiveDate ?? undefined,
    circularNote: params.circularNote ?? undefined,
  };
}
