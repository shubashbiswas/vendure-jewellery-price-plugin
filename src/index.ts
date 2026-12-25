export { JewelleryPricePlugin } from './jewellery-price.plugin';
export {
  JEWELLERY_PRICE_PLUGIN_OPTIONS,
  GLOBAL_CHANNEL_SCOPE,
  resolveChannelScope,
  buildSettingsKey,
  WEIGHT_CONSTANTS,
  DEFAULT_METAL_RATES,
  INDIA_DEFAULT_METAL_RATES,
  GLOBAL_DEFAULT_METAL_RATES,
  MARKET_PRESETS,
  getPresetConfig,
  DEFAULT_SETTINGS,
  manageJewelleryPricesPermission,
  type MarketPreset,
  type QuoteUnit,
  type MarketPresetConfig,
} from './constants';
export { MetalRate } from './entities/metal-rate.entity';
export { MetalRateHistory } from './entities/metal-rate-history.entity';
export { JewelleryPriceSettings } from './entities/jewellery-price-settings.entity';
export { MetalRateService } from './services/metal-rate.service';
export { JewelleryPriceSettingsService } from './services/jewellery-price-settings.service';
export { JewelleryPricingService } from './services/jewellery-pricing.service';
export {
  JewelleryCatalogSyncService,
  type SyncCatalogJobData,
} from './services/jewellery-catalog-sync.service';
export { OrderSnapshotSubscriber } from './services/order-snapshot.subscriber';
export { JewelleryOrderItemPriceStrategy } from './strategies/jewellery-order-item-price.strategy';
export { JewelleryVariantPriceStrategy } from './strategies/jewellery-variant-price.strategy';
export {
  convertBanglaUnitsToGrams,
  convertWeightToGrams,
  gramsToBhori,
  ratePerGramToBhori,
  ratePerBhoriToGram,
  ratePerGramTo10Grams,
  ratePer10GramsToGram,
  ratePerGramToTroyOz,
  ratePerTroyOzToGram,
  detectMetalType,
  computeJewelleryPriceBreakdown,
} from './utils/pricing-math';
export {
  METAL_PURITIES,
  VALID_METAL_TYPES,
  isValidMetalType,
  isPurityValidForMetal,
  validateJewelleryCustomFields,
} from './utils/validation';
export type {
  MetalType,
  MakingChargeType,
  VatPricingMode,
  WeightUnit,
  JewelleryPricePluginOptions,
  BengaliWeightInput,
  UpdateMetalRateInput,
  UpdateJewelleryPriceSettingsInput,
  UpdateJewelleryVariantSpecsInput,
  JewelleryPriceBreakdown,
  SyncCatalogPricesResult,
  JewelleryCustomFieldValues,
} from './types';
