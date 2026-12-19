import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import {
  Logger,
  RequestContext,
  RequestContextService,
  TransactionalConnection,
  UserInputError,
} from '@vendure/core';
import {
  getPresetConfig,
  JEWELLERY_PRICE_PLUGIN_OPTIONS,
} from '../constants';
import { JewelleryPriceSettings } from '../entities/jewellery-price-settings.entity';
import {
  JewelleryPricePluginOptions,
  UpdateJewelleryPriceSettingsInput,
} from '../types';

const SINGLETON_KEY = 'singleton';
const LOGGER_CTX = 'JewelleryPricePlugin';

@Injectable()
export class JewelleryPriceSettingsService implements OnApplicationBootstrap {
  constructor(
    private connection: TransactionalConnection,
    private requestContextService: RequestContextService,
    @Inject(JEWELLERY_PRICE_PLUGIN_OPTIONS)
    private options: JewelleryPricePluginOptions,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.options.seedDefaults === false) {
      return;
    }

    try {
      const ctx = await this.requestContextService.create({ apiType: 'admin' });
      await this.getSettings(ctx);

      const repo = this.connection.getRepository(ctx, JewelleryPriceSettings);
      const presets =
        this.options.seedMarketPresets &&
        this.options.seedMarketPresets.length > 0
          ? this.options.seedMarketPresets
          : [];

      for (const presetKey of presets) {
        const preset = getPresetConfig(presetKey);
        const code = preset.currencyCode.toUpperCase();
        const key = `currency:${code}`;
        const exists = await repo.findOne({ where: { key } });
        if (exists) continue;
        await repo.save(
          repo.create({
            key,
            currencyCode: code,
            makingChargeType: preset.makingChargeType,
            makingChargeValue: preset.makingChargeValue,
            defaultWastagePercent: preset.defaultWastagePercent,
            enableGovtVat: preset.enableGovtVat,
            govtVatRate: preset.govtVatRate,
            enableSplitTax: preset.enableSplitTax,
            makingChargeTaxRate: preset.makingChargeTaxRate,
            vatPricingMode: preset.vatPricingMode,
            effectiveDate: new Date().toISOString().slice(0, 10),
            circularNote: preset.circularNote,
            currencySymbol: preset.currencySymbol,
            rateSourceLabel: preset.rateSourceLabel,
            taxLabel: preset.taxLabel,
            quoteUnit: preset.quoteUnit,
            enableRateHistory: this.options.enableRateHistory ?? true,
            allowedCurrencies: this.options.allowedCurrencies?.length
              ? this.options.allowedCurrencies
                  .map((c) => c.trim().toUpperCase())
                  .filter(Boolean)
                  .join(',')
              : null,
          }),
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      Logger.warn(
        `Skipped default jewellery settings seeding: ${msg}`,
        LOGGER_CTX,
      );
    }
  }

  async findAll(ctx: RequestContext): Promise<JewelleryPriceSettings[]> {
    const repo = this.connection.getRepository(ctx, JewelleryPriceSettings);
    await this.getSettings(ctx);
    return repo.find({ order: { currencyCode: 'ASC', id: 'ASC' } });
  }

  async getSettings(
    ctx: RequestContext,
    currencyCode?: string | null,
  ): Promise<JewelleryPriceSettings> {
    const repo = this.connection.getRepository(ctx, JewelleryPriceSettings);
    const normalizedCode = currencyCode?.trim().toUpperCase() || null;

    if (normalizedCode) {
      const regional = await repo.findOne({
        where: { key: `currency:${normalizedCode}` },
      });
      if (regional) {
        return regional;
      }
    }

    let settings = await repo.findOne({ where: { key: SINGLETON_KEY } });

    if (!settings) {
      const preset = getPresetConfig(this.options.marketPreset);
      settings = repo.create({
        key: SINGLETON_KEY,
        currencyCode: null,
        makingChargeType: preset.makingChargeType,
        makingChargeValue: preset.makingChargeValue,
        defaultWastagePercent: preset.defaultWastagePercent,
        enableGovtVat: preset.enableGovtVat,
        govtVatRate: preset.govtVatRate,
        enableSplitTax: preset.enableSplitTax,
        makingChargeTaxRate: preset.makingChargeTaxRate,
        vatPricingMode: preset.vatPricingMode,
        effectiveDate: new Date().toISOString().slice(0, 10),
        circularNote: preset.circularNote,
        currencySymbol: preset.currencySymbol,
        rateSourceLabel: preset.rateSourceLabel,
        taxLabel: preset.taxLabel,
        quoteUnit: preset.quoteUnit,
        enableRateHistory: this.options.enableRateHistory ?? true,
        allowedCurrencies: this.options.allowedCurrencies?.length
          ? this.options.allowedCurrencies
              .map((c) => c.trim().toUpperCase())
              .filter(Boolean)
              .join(',')
          : null,
      });
      settings = await repo.save(settings);
    }

    return settings;
  }

  async updateSettings(
    ctx: RequestContext,
    input: UpdateJewelleryPriceSettingsInput,
  ): Promise<JewelleryPriceSettings> {
    if (input.makingChargeValue !== undefined && input.makingChargeValue < 0) {
      throw new UserInputError('makingChargeValue cannot be negative.');
    }
    if (
      input.defaultWastagePercent !== undefined &&
      input.defaultWastagePercent < 0
    ) {
      throw new UserInputError('defaultWastagePercent cannot be negative.');
    }
    if (
      input.govtVatRate !== undefined &&
      (input.govtVatRate < 0 || input.govtVatRate > 100)
    ) {
      throw new UserInputError('govtVatRate must be between 0 and 100.');
    }
    if (
      input.makingChargeTaxRate !== undefined &&
      (input.makingChargeTaxRate < 0 || input.makingChargeTaxRate > 100)
    ) {
      throw new UserInputError(
        'makingChargeTaxRate must be between 0 and 100.',
      );
    }

    const repo = this.connection.getRepository(ctx, JewelleryPriceSettings);
    const targetCurrency = input.currencyCode?.trim().toUpperCase() || null;
    let settings: JewelleryPriceSettings;

    if (targetCurrency) {
      const key = `currency:${targetCurrency}`;
      const existing = await repo.findOne({ where: { key } });
      if (existing) {
        settings = existing;
      } else {
        const fallback = await this.getSettings(ctx);
        settings = repo.create({
          key,
          currencyCode: targetCurrency,
          makingChargeType: fallback.makingChargeType,
          makingChargeValue: fallback.makingChargeValue,
          defaultWastagePercent: fallback.defaultWastagePercent,
          enableGovtVat: fallback.enableGovtVat,
          govtVatRate: fallback.govtVatRate,
          enableSplitTax: fallback.enableSplitTax,
          makingChargeTaxRate: fallback.makingChargeTaxRate,
          vatPricingMode: fallback.vatPricingMode,
          effectiveDate: fallback.effectiveDate,
          circularNote: fallback.circularNote,
          currencySymbol: fallback.currencySymbol,
          rateSourceLabel: fallback.rateSourceLabel,
          taxLabel: fallback.taxLabel,
          quoteUnit: fallback.quoteUnit,
          enableRateHistory: fallback.enableRateHistory,
          allowedCurrencies: fallback.allowedCurrencies,
        });
      }
    } else {
      settings = await this.getSettings(ctx);
    }

    if (input.makingChargeType !== undefined) {
      settings.makingChargeType = input.makingChargeType;
    }
    if (input.makingChargeValue !== undefined) {
      settings.makingChargeValue = input.makingChargeValue;
    }
    if (input.defaultWastagePercent !== undefined) {
      settings.defaultWastagePercent = input.defaultWastagePercent;
    }
    if (input.enableGovtVat !== undefined) {
      settings.enableGovtVat = input.enableGovtVat;
    }
    if (input.govtVatRate !== undefined) {
      settings.govtVatRate = input.govtVatRate;
    }
    if (input.enableSplitTax !== undefined) {
      settings.enableSplitTax = input.enableSplitTax;
    }
    if (input.makingChargeTaxRate !== undefined) {
      settings.makingChargeTaxRate = input.makingChargeTaxRate;
    }
    if (input.vatPricingMode !== undefined) {
      settings.vatPricingMode = input.vatPricingMode;
    }
    if (input.effectiveDate !== undefined) {
      settings.effectiveDate = input.effectiveDate;
    }
    if (input.circularNote !== undefined) {
      settings.circularNote = input.circularNote;
    }
    if (input.currencySymbol !== undefined) {
      settings.currencySymbol = input.currencySymbol;
    }
    if (input.rateSourceLabel !== undefined) {
      settings.rateSourceLabel = input.rateSourceLabel;
    }
    if (input.taxLabel !== undefined) {
      settings.taxLabel = input.taxLabel;
    }
    if (input.quoteUnit !== undefined) {
      settings.quoteUnit = input.quoteUnit;
    }
    if (input.enableRateHistory !== undefined) {
      settings.enableRateHistory = input.enableRateHistory;
    }
    if (input.allowedCurrencies !== undefined) {
      const normalized = (input.allowedCurrencies ?? '')
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean);
      settings.allowedCurrencies =
        normalized.length > 0 ? Array.from(new Set(normalized)).join(',') : null;
    }

    return repo.save(settings);
  }
}
