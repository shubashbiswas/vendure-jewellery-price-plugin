import { DefaultMetalRateSeed, MarketPreset, QuoteUnit } from './constants';

export type MetalType = 'Gold' | 'Silver' | 'Platinum' | 'Palladium';

export type MakingChargeType =
  | 'percentage'
  | 'fixed_per_gram'
  | 'fixed_per_bhori';

export type VatPricingMode = 'inclusive' | 'exclusive';

export type WeightUnit =
  | 'gram'
  | 'ten_gram'
  | 'bhori'
  | 'tola'
  | 'poun'
  | 'troy_oz'
  | 'dwt'
  | 'carat';

/**
 * Options passed into `JewelleryPricePlugin.init(options)` in `vendure-config.ts`.
 * Plugins never read `process.env` directly per Vendure AI-assisted dev guidelines.
 */
export interface JewelleryPricePluginOptions {
  /**
   * Regional market preset used for default currency, tax rules, labels, and seeded rates:
   * - `'BD'` (default): Bangladesh BAJUS (BDT, ৳, Bhori, 5% NBR VAT inclusive)
   * - `'IN'`: India IBJA/BIS (INR, ₹, 10g quote, 3% GST exclusive, optional split 5% making tax)
   * - `'GLOBAL'`: Global bullion (USD, $, Troy Ounce, tax exclusive, includes Palladium)
   */
  marketPreset?: MarketPreset;
  /**
   * Default ISO 4217 currency code used when seeding initial rates (overrides preset currency).
   */
  defaultCurrencyCode?: string;
  /**
   * Optional list of market presets to seed metal rates for on bootstrap (e.g. `['BD', 'IN', 'GLOBAL']`).
   * Seeding is idempotent per `(metalType, purity, currencyCode)` so existing rates are preserved.
   */
  seedMarketPresets?: MarketPreset[];
  /**
   * Seed default metal rates and settings automatically on application bootstrap
   * when no records exist yet (default: `true`).
   */
  seedDefaults?: boolean;
  /**
   * Override the default initial metal rates seeded on bootstrap.
   */
  initialRates?: DefaultMetalRateSeed[];
  /**
   * Automatically snapshot metal rates, weights, wastage, making charges, and tax onto
   * OrderLine custom fields when an order transitions into one of `snapshotOnOrderStates`
   * (default: `true`).
   */
  enableOrderSnapshotting?: boolean;
  /**
   * Order states that trigger rate snapshotting (default: `['ArrangingPayment', 'PaymentAuthorized', 'PaymentSettled']`).
   */
  snapshotOnOrderStates?: string[];
  /**
   * Optional custom multiplier for minor currency units (default: `100`, e.g. BDT paisa / INR paise / USD cents).
   */
  minorUnitFactor?: number;
  /**
   * Optional FacetValue code used to gate the Jewellery Pricing & Specs block on the
   * Vendure Dashboard Product Detail page (e.g. `'jewellery'`). When unset, the block
   * renders on all products.
   */
  jewelleryFacetValueCode?: string;
  /**
   * Automatically sync `Metal` and `Purity` facet values on a ProductVariant whenever
   * jewellery specs are saved via `updateJewelleryVariantSpecs` (default: `true`).
   */
  syncFacetValues?: boolean;
  /**
   * Record immutable `MetalRateHistory` entries whenever a rate value changes
   * (default: `true`). Set to `false` to disable history recording.
   */
  enableRateHistory?: boolean;
  /**
   * Optional ISO 4217 currency allowlist (e.g. `['BDT']` for single-region stores).
   * Restricts default seeding and rate-history recording to only these currencies.
   */
  allowedCurrencies?: string[];
  /**
   * Enable strict per-Channel isolation for metal rates, pricing settings,
   * rate history, and catalog price syncs (for shared multi-tenant Vendure clusters).
   * Non-default channels read/write under their own `channelId` scope while
   * `__default_channel__` holds the `'__global__'` platform fallback defaults.
   * Default: `false` (preserves single-tenant behavior).
   */
  multiTenantMode?: boolean;
}

export interface BengaliWeightInput {
  bhori?: number;
  ana?: number;
  rotti?: number;
  point?: number;
}

export interface UpdateMetalRateInput {
  metalType: MetalType;
  purity: string;
  displayName?: string;
  purityLabel?: string;
  /**
   * Provide `ratePerGram`, `ratePerBhori`, `ratePer10Grams`, or `ratePerTroyOz`
   * (in major currency units). Precedence: Gram > 10g > Bhori > Troy Oz.
   */
  ratePerGram?: number;
  ratePer10Grams?: number;
  ratePerBhori?: number;
  ratePerTroyOz?: number;
  /** ISO 4217 currency code scoping this rate (e.g. 'BDT', 'INR', 'USD'). */
  currencyCode?: string;
  effectiveDate?: string;
  circularNote?: string;
  isActive?: boolean;
}

export interface UpdateJewelleryPriceSettingsInput {
  /** Optional ISO 4217 currency code (e.g. 'BDT', 'INR', 'USD'). Omit to update global fallback. */
  currencyCode?: string | null;
  makingChargeType?: MakingChargeType;
  makingChargeValue?: number;
  defaultWastagePercent?: number;
  enableGovtVat?: boolean;
  govtVatRate?: number;
  enableSplitTax?: boolean;
  makingChargeTaxRate?: number;
  vatPricingMode?: VatPricingMode;
  effectiveDate?: string;
  circularNote?: string;
  currencySymbol?: string;
  rateSourceLabel?: string;
  taxLabel?: string;
  quoteUnit?: QuoteUnit;
  enableRateHistory?: boolean;
  allowedCurrencies?: string | null;
}

export interface JewelleryPriceBreakdown {
  productVariantId?: string;
  currencyCode: string;
  metalType: MetalType;
  purity: string;
  netWeightGrams: number;
  ratePerGram: number;
  ratePer10Grams: number;
  ratePerBhori: number;
  ratePerTroyOz: number;
  metalValue: number;
  wastagePercent: number;
  wastageValue: number;
  makingCharge: number;
  stoneValue: number;
  subtotal: number;
  vatRate: number;
  metalTaxAmount: number;
  makingChargeTaxRate: number;
  makingChargeTaxAmount: number;
  vatAmount: number;
  vatMode: VatPricingMode;
  /** Final unit price in major currency units (rounded to nearest whole unit). */
  totalPrice: number;
  /** Final unit price in minor currency units (e.g. paisa / paise / cents) for Vendure. */
  totalPriceMinorUnits: number;
  /** True when the returned `totalPriceMinorUnits` already includes tax (`vatMode === 'inclusive'`). */
  priceIncludesTax: boolean;
  effectiveDate?: string;
  circularNote?: string;
  hallmarkCert?: string;
  certifyingBody?: string;
  certificateUrl?: string;
  buybackEligible?: boolean;
  buybackDeductionPercent?: number;
  estimatedBuybackValue?: number;
}

export interface SyncCatalogPricesResult {
  dryRun: boolean;
  totalScanned: number;
  totalUpdated: number;
  skipped: number;
  updatedVariantIds: string[];
}

export interface JewelleryCustomFieldValues {
  isJewellery?: boolean | null;
  metalType?: string | null;
  goldPurity?: string | null;
  netWeightGrams?: number | null;
  grossWeight?: string | null;
  stoneWeight?: string | null;
  stoneValue?: number | null;
  stoneValueByCurrency?: string | null;
  wastagePercent?: number | null;
  customMakingCharge?: number | null;
  customMakingChargeByCurrency?: string | null;
  hallmarkCert?: string | null;
  certifyingBody?: string | null;
  certificateUrl?: string | null;
  buybackEligible?: boolean | null;
  buybackDeductionPercent?: number | null;
  hsnCode?: string | null;
}

export interface UpdateJewelleryVariantSpecsInput {
  productVariantId: string;
  isJewellery: boolean;
  metalType?: MetalType | null;
  goldPurity?: string | null;
  netWeightGrams?: number | null;
  grossWeight?: string | null;
  stoneWeight?: string | null;
  stoneValue?: number | null;
  stoneValueByCurrency?: string | null;
  customMakingCharge?: number | null;
  customMakingChargeByCurrency?: string | null;
  wastagePercent?: number | null;
  hallmarkCert?: string | null;
  certifyingBody?: string | null;
  certificateUrl?: string | null;
  buybackEligible?: boolean | null;
  buybackDeductionPercent?: number | null;
  hsnCode?: string | null;
}
