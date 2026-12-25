import { WEIGHT_CONSTANTS } from '../constants';

const DECIMAL_SCALE_DIGITS = 8;
const DECIMAL_SCALE = 10n ** BigInt(DECIMAL_SCALE_DIGITS);

/**
 * Parse a finite number into an exact scaled BigInt (10^8 precision) without external deps.
 */
function toScaledBigInt(value: number): bigint {
  if (!Number.isFinite(value)) return 0n;
  const fixed = value.toFixed(DECIMAL_SCALE_DIGITS);
  const negative = fixed.startsWith('-');
  const unsigned = negative ? fixed.slice(1) : fixed;
  const [intPart, fracPart = ''] = unsigned.split('.');
  const padded = fracPart.padEnd(DECIMAL_SCALE_DIGITS, '0').slice(0, DECIMAL_SCALE_DIGITS);
  const raw = BigInt(intPart || '0') * DECIMAL_SCALE + BigInt(padded || '0');
  return negative ? -raw : raw;
}

/**
 * Half-up rounding of a scaled BigInt back to a JS integer.
 */
function scaledRoundToInt(scaled: bigint): number {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const rounded = (abs + DECIMAL_SCALE / 2n) / DECIMAL_SCALE;
  return Number(negative ? -rounded : rounded);
}

/**
 * Exact scaled multiplication: (a * b) in DECIMAL_SCALE units.
 */
function scaledMul(a: bigint, b: bigint): bigint {
  const prod = a * b;
  const negative = prod < 0n;
  const abs = negative ? -prod : prod;
  const res = (abs + DECIMAL_SCALE / 2n) / DECIMAL_SCALE;
  return negative ? -res : res;
}

/**
 * Exact scaled division: (a / b) in DECIMAL_SCALE units.
 */
function scaledDiv(a: bigint, b: bigint): bigint {
  if (b === 0n) return 0n;
  const num = a * DECIMAL_SCALE;
  const negative = (num < 0n) !== (b < 0n);
  const absNum = num < 0n ? -num : num;
  const absDen = b < 0n ? -b : b;
  const res = (absNum + absDen / 2n) / absDen;
  return negative ? -res : res;
}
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

  // Use exact BigInt scaled decimal arithmetic (10^8 scale) to prevent IEEE-754 drift
  const HUNDRED_SCALED = 100n * DECIMAL_SCALE;
  const BHORI_SCALED = toScaledBigInt(WEIGHT_CONSTANTS.BHORI_TO_GRAM);
  const netWeightScaled = toScaledBigInt(netWeightGrams);
  const ratePerGramScaled = toScaledBigInt(ratePerGram);
  const metalValueScaled = scaledMul(netWeightScaled, ratePerGramScaled);

  // Wastage / VA (%)
  const wastagePercent = Math.max(0, Number(params.wastagePercent ?? 0));
  const wastageValueScaled = scaledDiv(
    scaledMul(metalValueScaled, toScaledBigInt(wastagePercent)),
    HUNDRED_SCALED,
  );

  // Making charge
  let makingChargeScaled: bigint;
  if (
    params.customMakingCharge !== undefined &&
    params.customMakingCharge !== null &&
    Number(params.customMakingCharge) > 0
  ) {
    makingChargeScaled = toScaledBigInt(Number(params.customMakingCharge));
  } else {
    const valScaled = toScaledBigInt(Number(params.makingChargeValue ?? 0));
    switch (params.makingChargeType) {
      case 'fixed_per_gram':
        makingChargeScaled = scaledMul(netWeightScaled, valScaled);
        break;
      case 'fixed_per_bhori':
        makingChargeScaled = scaledMul(
          scaledDiv(netWeightScaled, BHORI_SCALED),
          valScaled,
        );
        break;
      case 'percentage':
      default:
        makingChargeScaled = scaledDiv(
          scaledMul(metalValueScaled, valScaled),
          HUNDRED_SCALED,
        );
        break;
    }
  }

  const stoneValueScaled = toScaledBigInt(Math.max(0, Number(params.stoneValue ?? 0)));
  const subtotalScaled =
    metalValueScaled + wastageValueScaled + makingChargeScaled + stoneValueScaled;

  // Tax calculation (supports flat BD NBR VAT / Global VAT & split India GST)
  const enableTax = Boolean(params.enableGovtVat);
  const vatRate = enableTax ? Number(params.govtVatRate ?? 0) : 0;
  const splitTax = enableTax && Boolean(params.enableSplitTax);
  const makingChargeTaxRate = splitTax
    ? Number(params.makingChargeTaxRate ?? 0)
    : vatRate;

  let metalTaxAmountScaled = 0n;
  let makingChargeTaxAmountScaled = 0n;
  let vatAmountScaled = 0n;

  if (enableTax) {
    if (splitTax) {
      const taxableGoodsScaled =
        metalValueScaled + wastageValueScaled + stoneValueScaled;
      metalTaxAmountScaled = scaledDiv(
        scaledMul(taxableGoodsScaled, toScaledBigInt(vatRate)),
        HUNDRED_SCALED,
      );
      makingChargeTaxAmountScaled = scaledDiv(
        scaledMul(makingChargeScaled, toScaledBigInt(makingChargeTaxRate)),
        HUNDRED_SCALED,
      );
      vatAmountScaled = metalTaxAmountScaled + makingChargeTaxAmountScaled;
    } else {
      vatAmountScaled = scaledDiv(
        scaledMul(subtotalScaled, toScaledBigInt(vatRate)),
        HUNDRED_SCALED,
      );
      metalTaxAmountScaled = vatAmountScaled;
      makingChargeTaxAmountScaled = 0n;
    }
  }

  const isInclusive = params.vatPricingMode === 'inclusive';
  const totalPrice = isInclusive
    ? scaledRoundToInt(subtotalScaled + vatAmountScaled)
    : scaledRoundToInt(subtotalScaled);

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
    metalValue: scaledRoundToInt(metalValueScaled),
    wastagePercent,
    wastageValue: scaledRoundToInt(wastageValueScaled),
    makingCharge: scaledRoundToInt(makingChargeScaled),
    stoneValue: scaledRoundToInt(stoneValueScaled),
    subtotal: scaledRoundToInt(subtotalScaled),
    vatRate,
    metalTaxAmount: scaledRoundToInt(metalTaxAmountScaled),
    makingChargeTaxRate,
    makingChargeTaxAmount: scaledRoundToInt(makingChargeTaxAmountScaled),
    vatAmount: scaledRoundToInt(vatAmountScaled),
    vatMode: params.vatPricingMode,
    totalPrice,
    totalPriceMinorUnits: totalPrice * minorUnitFactor,
    priceIncludesTax: isInclusive,
    effectiveDate: params.effectiveDate ?? undefined,
    circularNote: params.circularNote ?? undefined,
  };
}
