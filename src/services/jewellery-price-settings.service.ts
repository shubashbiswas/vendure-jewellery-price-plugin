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
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      Logger.warn(
        `Skipped default jewellery settings seeding: ${msg}`,
        LOGGER_CTX,
      );
    }
  }

  async getSettings(ctx: RequestContext): Promise<JewelleryPriceSettings> {
    const repo = this.connection.getRepository(ctx, JewelleryPriceSettings);
    let settings = await repo.findOne({ where: { key: SINGLETON_KEY } });

    if (!settings) {
      const preset = getPresetConfig(this.options.marketPreset);
      settings = repo.create({
        key: SINGLETON_KEY,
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
    const settings = await this.getSettings(ctx);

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

    return repo.save(settings);
  }
}
