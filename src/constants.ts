import { PermissionDefinition } from '@vendure/core';

/**
 * Dependency injection token for plugin initialization options.
 */
export const JEWELLERY_PRICE_PLUGIN_OPTIONS = Symbol(
  'JEWELLERY_PRICE_PLUGIN_OPTIONS',
);

/**
 * Sentinel scope value stored in `channelScope` for platform-wide fallback rows
 * (avoids PostgreSQL NULL-distinctness quirks in composite UNIQUE indexes).
 */
export const GLOBAL_CHANNEL_SCOPE = '__global__';

/**
 * Resolve the storage scope for rates, settings, and history rows.
 * - Single-tenant mode (default) always uses `GLOBAL_CHANNEL_SCOPE`.
 * - Multi-tenant mode scopes non-default channels to `String(ctx.channelId)` while
 *   keeping `__default_channel__` mapped to `GLOBAL_CHANNEL_SCOPE` (platform defaults).
 */
export function resolveChannelScope(
  ctx: { channelId?: string | number | null; channel?: { code?: string | null } | null },
  multiTenantMode = false,
): string {
  if (!multiTenantMode) {
    return GLOBAL_CHANNEL_SCOPE;
  }
  const channelCode = ctx.channel?.code;
  if (!ctx.channelId || !channelCode || channelCode === '__default_channel__') {
    return GLOBAL_CHANNEL_SCOPE;
  }
  return String(ctx.channelId);
}

/**
 * Deterministic unique key for `JewelleryPriceSettings` scoped by channel and optional currency.
 */
export function buildSettingsKey(
  channelScope: string,
  currencyCode?: string | null,
): string {
  const normCurrency = currencyCode?.trim().toUpperCase() || null;
  if (channelScope === GLOBAL_CHANNEL_SCOPE) {
    return normCurrency ? `currency:${normCurrency}` : 'singleton';
  }
  return normCurrency
    ? `channel:${channelScope}:currency:${normCurrency}`
    : `channel:${channelScope}`;
}

/**
 * Regional & global precious-metal weight conversion constants (in grams).
 * - BAJUS Bhori / Tola : 11.664 g (16 Ana, 96 Rotti, 960 Point; 1 Rotti = 10 Point)
 * - Indian/PK/NP Tola  : 11.6638038 g
 * - Sri Lanka Poun     : 8 g (1 Sovereign)
 * - 10 Grams (India)   : 10 g (standard IBJA/retail bullion quote unit)
 * - Troy Ounce (Global): 31.1034768 g
 * - Pennyweight (DWT)  : 1.55517384 g (1/20 Troy Oz)
 * - Carat (Gemstones)  : 0.2 g
 */
export const WEIGHT_CONSTANTS = {
  BHORI_TO_GRAM: 11.664,
  ANA_TO_GRAM: 0.729,
  ROTTI_TO_GRAM: 0.1215,
  // 11.664 / 960 = 0.01215 g (1 Vori/Bhori = 96 Rotti = 960 Point, 1 Rotti = 10 Point)
  POINT_TO_GRAM: 0.01215,
  TEN_GRAMS: 10,
  TOLA_TO_GRAM: 11.6638038,
  POUN_TO_GRAM: 8,
  TROY_OZ_TO_GRAM: 31.1034768,
  DWT_TO_GRAM: 1.55517384,
  CARAT_TO_GRAM: 0.2,
} as const;

/**
 * Custom Admin API permission for managing metal rates & jewellery pricing settings.
 */
export const manageJewelleryPricesPermission = new PermissionDefinition({
  name: 'ManageJewelleryPrices',
  description:
    'Allows reading and updating metal rates, making charges, wastage, and tax settings.',
});

export interface DefaultMetalRateSeed {
  metalType: 'Gold' | 'Silver' | 'Platinum' | 'Palladium';
  purity: string;
  displayName: string;
  purityLabel: string;
  /** Price per gram in major currency units. */
  ratePerGram: number;
}

export type MarketPreset = 'BD' | 'IN' | 'PK' | 'NP' | 'LK' | 'GLOBAL';

export type QuoteUnit = 'bhori' | 'tola' | 'ten_gram' | 'poun' | 'troy_oz';

export interface MarketPresetConfig {
  currencyCode: string;
  currencySymbol: string;
  rateSourceLabel: string;
  taxLabel: string;
  quoteUnit: QuoteUnit;
  makingChargeType: 'percentage' | 'fixed_per_gram' | 'fixed_per_bhori';
  makingChargeValue: number;
  defaultWastagePercent: number;
  enableGovtVat: boolean;
  govtVatRate: number;
  enableSplitTax: boolean;
  makingChargeTaxRate: number;
  vatPricingMode: 'inclusive' | 'exclusive';
  circularNote: string;
  defaultRates: DefaultMetalRateSeed[];
}

/**
 * Default BAJUS metal rates (Bangladesh).
 */
export const DEFAULT_METAL_RATES: DefaultMetalRateSeed[] = [
  {
    metalType: 'Gold',
    purity: '22K',
    displayName: '22 Karat Gold',
    purityLabel: '91.6% Cadmium',
    ratePerGram: 12302,
  },
  {
    metalType: 'Gold',
    purity: '21K',
    displayName: '21 Karat Gold',
    purityLabel: '87.5% Purity',
    ratePerGram: 11744,
  },
  {
    metalType: 'Gold',
    purity: '18K',
    displayName: '18 Karat Gold',
    purityLabel: '75.0% Purity',
    ratePerGram: 10066,
  },
  {
    metalType: 'Gold',
    purity: 'Traditional',
    displayName: 'Traditional Gold (সনাতন)',
    purityLabel: 'Traditional',
    ratePerGram: 8235,
  },
  {
    metalType: 'Silver',
    purity: 'Silver 925',
    displayName: 'Silver 925 (খাঁটি রূপা)',
    purityLabel: '92.5% Sterling',
    ratePerGram: 210,
  },
  {
    metalType: 'Platinum',
    purity: 'Platinum 950',
    displayName: 'Platinum 950 (প্লাটিনাম)',
    purityLabel: '95.0% Pure',
    ratePerGram: 4800,
  },
];

/**
 * Default BIS Hallmark / IBJA reference rates (India, INR per gram).
 */
export const INDIA_DEFAULT_METAL_RATES: DefaultMetalRateSeed[] = [
  {
    metalType: 'Gold',
    purity: '24K',
    displayName: '24K Gold (999)',
    purityLabel: '99.9% Fine',
    ratePerGram: 8000,
  },
  {
    metalType: 'Gold',
    purity: '22K',
    displayName: '22K Gold (916 BIS)',
    purityLabel: '91.6% Hallmark',
    ratePerGram: 7330,
  },
  {
    metalType: 'Gold',
    purity: '20K',
    displayName: '20K Gold (833 BIS)',
    purityLabel: '83.3% Hallmark',
    ratePerGram: 6665,
  },
  {
    metalType: 'Gold',
    purity: '18K',
    displayName: '18K Gold (750 BIS)',
    purityLabel: '75.0% Hallmark',
    ratePerGram: 6000,
  },
  {
    metalType: 'Gold',
    purity: '14K',
    displayName: '14K Gold (585 BIS)',
    purityLabel: '58.5% Hallmark',
    ratePerGram: 4680,
  },
  {
    metalType: 'Silver',
    purity: 'Silver 999',
    displayName: 'Silver 999 (Fine)',
    purityLabel: '99.9% Fine',
    ratePerGram: 95,
  },
  {
    metalType: 'Silver',
    purity: 'Silver 925',
    displayName: 'Silver 925 (Sterling)',
    purityLabel: '92.5% Sterling',
    ratePerGram: 88,
  },
  {
    metalType: 'Platinum',
    purity: 'Platinum 950',
    displayName: 'Platinum 950',
    purityLabel: '95.0% Pure',
    ratePerGram: 3200,
  },
];

/**
 * Default global bullion spot reference rates (USD per gram).
 */
export const GLOBAL_DEFAULT_METAL_RATES: DefaultMetalRateSeed[] = [
  {
    metalType: 'Gold',
    purity: '24K',
    displayName: '24K Gold (999)',
    purityLabel: '99.9% Fine',
    ratePerGram: 85,
  },
  {
    metalType: 'Gold',
    purity: '22K',
    displayName: '22K Gold (916)',
    purityLabel: '91.6% Purity',
    ratePerGram: 78,
  },
  {
    metalType: 'Gold',
    purity: '18K',
    displayName: '18K Gold (750)',
    purityLabel: '75.0% Purity',
    ratePerGram: 64,
  },
  {
    metalType: 'Gold',
    purity: '14K',
    displayName: '14K Gold (585)',
    purityLabel: '58.5% Purity',
    ratePerGram: 50,
  },
  {
    metalType: 'Gold',
    purity: '10K',
    displayName: '10K Gold (417)',
    purityLabel: '41.7% Purity',
    ratePerGram: 36,
  },
  {
    metalType: 'Gold',
    purity: '9K',
    displayName: '9K Gold (375)',
    purityLabel: '37.5% Purity',
    ratePerGram: 32,
  },
  {
    metalType: 'Silver',
    purity: 'Silver 925',
    displayName: 'Silver 925 (Sterling)',
    purityLabel: '92.5% Sterling',
    ratePerGram: 1.05,
  },
  {
    metalType: 'Platinum',
    purity: 'Platinum 950',
    displayName: 'Platinum 950',
    purityLabel: '95.0% Pure',
    ratePerGram: 34,
  },
  {
    metalType: 'Palladium',
    purity: 'Palladium 950',
    displayName: 'Palladium 950',
    purityLabel: '95.0% Pure',
    ratePerGram: 33,
  },
];

export const MARKET_PRESETS: Record<MarketPreset, MarketPresetConfig> = {
  BD: {
    currencyCode: 'BDT',
    currencySymbol: '৳',
    rateSourceLabel: 'BAJUS',
    taxLabel: 'NBR VAT',
    quoteUnit: 'bhori',
    makingChargeType: 'percentage',
    makingChargeValue: 12,
    defaultWastagePercent: 0,
    enableGovtVat: true,
    govtVatRate: 5,
    enableSplitTax: false,
    makingChargeTaxRate: 5,
    vatPricingMode: 'inclusive',
    circularNote: 'BAJUS Approved Standard Market Rate',
    defaultRates: DEFAULT_METAL_RATES,
  },
  IN: {
    currencyCode: 'INR',
    currencySymbol: '₹',
    rateSourceLabel: 'IBJA / BIS',
    taxLabel: 'GST',
    quoteUnit: 'ten_gram',
    makingChargeType: 'percentage',
    makingChargeValue: 10,
    defaultWastagePercent: 0,
    enableGovtVat: true,
    govtVatRate: 3,
    enableSplitTax: false,
    makingChargeTaxRate: 5,
    vatPricingMode: 'exclusive',
    circularNote: 'IBJA / BIS Hallmark Standard Market Rate',
    defaultRates: INDIA_DEFAULT_METAL_RATES,
  },
  PK: {
    currencyCode: 'PKR',
    currencySymbol: 'Rs',
    rateSourceLabel: 'APGJSA',
    taxLabel: 'GST',
    quoteUnit: 'tola',
    makingChargeType: 'percentage',
    makingChargeValue: 10,
    defaultWastagePercent: 0,
    enableGovtVat: false,
    govtVatRate: 18,
    enableSplitTax: false,
    makingChargeTaxRate: 18,
    vatPricingMode: 'exclusive',
    circularNote: 'All Pakistan Gems & Jewellers Sarafa Association Rate',
    defaultRates: [
      { metalType: 'Gold', purity: '24K', displayName: '24K Gold (Fine)', purityLabel: '99.9% Fine', ratePerGram: 24000 },
      { metalType: 'Gold', purity: '22K', displayName: '22K Gold', purityLabel: '91.6% Purity', ratePerGram: 22000 },
      { metalType: 'Gold', purity: '21K', displayName: '21K Gold', purityLabel: '87.5% Purity', ratePerGram: 21000 },
      { metalType: 'Gold', purity: '18K', displayName: '18K Gold', purityLabel: '75.0% Purity', ratePerGram: 18000 },
      { metalType: 'Silver', purity: 'Silver 925', displayName: 'Silver 925 (Chandi)', purityLabel: '92.5% Sterling', ratePerGram: 280 },
      { metalType: 'Platinum', purity: 'Platinum 950', displayName: 'Platinum 950', purityLabel: '95.0% Pure', ratePerGram: 9500 },
    ],
  },
  NP: {
    currencyCode: 'NPR',
    currencySymbol: 'रू',
    rateSourceLabel: 'FENEGOSIDA',
    taxLabel: 'VAT',
    quoteUnit: 'tola',
    makingChargeType: 'percentage',
    makingChargeValue: 10,
    defaultWastagePercent: 0,
    enableGovtVat: false,
    govtVatRate: 13,
    enableSplitTax: false,
    makingChargeTaxRate: 13,
    vatPricingMode: 'exclusive',
    circularNote: 'FENEGOSIDA Standard Daily Market Rate',
    defaultRates: [
      { metalType: 'Gold', purity: '24K', displayName: '24K Fine Gold (छापावाल)', purityLabel: '99.9% Fine', ratePerGram: 13800 },
      { metalType: 'Gold', purity: '22K', displayName: '22K Tejabi / Hallmark Gold', purityLabel: '91.6% Purity', ratePerGram: 12650 },
      { metalType: 'Gold', purity: '18K', displayName: '18K Gold', purityLabel: '75.0% Purity', ratePerGram: 10350 },
      { metalType: 'Silver', purity: 'Silver 925', displayName: 'Silver 925', purityLabel: '92.5% Sterling', ratePerGram: 165 },
      { metalType: 'Platinum', purity: 'Platinum 950', displayName: 'Platinum 950', purityLabel: '95.0% Pure', ratePerGram: 5200 },
    ],
  },
  LK: {
    currencyCode: 'LKR',
    currencySymbol: 'Rs',
    rateSourceLabel: 'NGJA',
    taxLabel: 'VAT',
    quoteUnit: 'poun',
    makingChargeType: 'percentage',
    makingChargeValue: 12,
    defaultWastagePercent: 0,
    enableGovtVat: false,
    govtVatRate: 18,
    enableSplitTax: false,
    makingChargeTaxRate: 18,
    vatPricingMode: 'exclusive',
    circularNote: 'Sri Lanka Gold Market Rate (1 Poun / Sovereign = 8 g)',
    defaultRates: [
      { metalType: 'Gold', purity: '24K', displayName: '24K Gold (Fine)', purityLabel: '99.9% Fine', ratePerGram: 27500 },
      { metalType: 'Gold', purity: '22K', displayName: '22K Gold (Sovereign Standard)', purityLabel: '91.6% Purity', ratePerGram: 25200 },
      { metalType: 'Gold', purity: '18K', displayName: '18K Gold', purityLabel: '75.0% Purity', ratePerGram: 20600 },
      { metalType: 'Silver', purity: 'Silver 925', displayName: 'Silver 925', purityLabel: '92.5% Sterling', ratePerGram: 320 },
      { metalType: 'Platinum', purity: 'Platinum 950', displayName: 'Platinum 950', purityLabel: '95.0% Pure', ratePerGram: 10500 },
    ],
  },
  GLOBAL: {
    currencyCode: 'USD',
    currencySymbol: '$',
    rateSourceLabel: 'Spot Market',
    taxLabel: 'VAT / Sales Tax',
    quoteUnit: 'troy_oz',
    makingChargeType: 'percentage',
    makingChargeValue: 15,
    defaultWastagePercent: 0,
    enableGovtVat: false,
    govtVatRate: 0,
    enableSplitTax: false,
    makingChargeTaxRate: 0,
    vatPricingMode: 'exclusive',
    circularNote: 'Global Precious Metal Spot Rate',
    defaultRates: GLOBAL_DEFAULT_METAL_RATES,
  },
};

export function getPresetConfig(
  preset: MarketPreset = 'BD',
): MarketPresetConfig {
  return MARKET_PRESETS[preset] ?? MARKET_PRESETS.BD;
}

export const DEFAULT_SETTINGS = {
  makingChargeType: 'percentage' as const,
  makingChargeValue: 12,
  defaultWastagePercent: 0,
  enableGovtVat: true,
  govtVatRate: 5,
  enableSplitTax: false,
  makingChargeTaxRate: 5,
  vatPricingMode: 'inclusive' as const,
  circularNote: 'BAJUS Approved Standard Market Rate',
  currencyCode: 'BDT',
  currencySymbol: '৳',
  rateSourceLabel: 'BAJUS',
  taxLabel: 'NBR VAT',
  quoteUnit: 'bhori' as QuoteUnit,
};
