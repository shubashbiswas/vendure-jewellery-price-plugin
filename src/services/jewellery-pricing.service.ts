import { Inject, Injectable } from '@nestjs/common';
import {
  Order,
  OrderLine,
  ProductVariant,
  ProductVariantPrice,
  RequestContext,
  TransactionalConnection,
} from '@vendure/core';
import { JEWELLERY_PRICE_PLUGIN_OPTIONS } from '../constants';
import {
  JewelleryCustomFieldValues,
  JewelleryPriceBreakdown,
  JewelleryPricePluginOptions,
  SyncCatalogPricesResult,
} from '../types';
import {
  computeJewelleryPriceBreakdown,
  detectMetalType,
} from '../utils/pricing-math';
import { JewelleryPriceSettingsService } from './jewellery-price-settings.service';
import { MetalRateService } from './metal-rate.service';

@Injectable()
export class JewelleryPricingService {
  constructor(
    private connection: TransactionalConnection,
    private metalRateService: MetalRateService,
    private settingsService: JewelleryPriceSettingsService,
    @Inject(JEWELLERY_PRICE_PLUGIN_OPTIONS)
    private options: JewelleryPricePluginOptions,
  ) {}

  private get minorUnitFactor(): number {
    return this.options.minorUnitFactor ?? 100;
  }

  /**
   * Compute full BAJUS price breakdown for a `ProductVariant` entity instance.
   * Returns `null` if the variant does not have a positive `netWeightGrams`
   * or no matching active metal rate exists.
   */
  async computeForVariant(
    ctx: RequestContext,
    variant: ProductVariant,
  ): Promise<JewelleryPriceBreakdown | null> {
    const customFields = (variant.customFields ??
      {}) as JewelleryCustomFieldValues;
    const netWeightGrams = Number(customFields.netWeightGrams ?? 0);

    if (!Number.isFinite(netWeightGrams) || netWeightGrams <= 0) {
      return null;
    }

    const purity = (customFields.goldPurity || '22K').trim();
    const metalType = detectMetalType(
      customFields.metalType,
      purity,
      variant.name,
    );

    const rate = await this.metalRateService.findByMetalAndPurity(
      ctx,
      metalType,
      purity,
      ctx.currencyCode,
    );
    if (!rate) {
      return null;
    }

    const settings = await this.settingsService.getSettings(ctx);

    // Custom fields store monetary values in minor units for Vendure consistency.
    const stoneValueMajor =
      customFields.stoneValue !== undefined && customFields.stoneValue !== null
        ? Number(customFields.stoneValue) / this.minorUnitFactor
        : 0;
    const customMakingMajor =
      customFields.customMakingCharge !== undefined &&
      customFields.customMakingCharge !== null &&
      Number(customFields.customMakingCharge) > 0
        ? Number(customFields.customMakingCharge) / this.minorUnitFactor
        : null;
    const wastagePercent =
      customFields.wastagePercent !== undefined &&
      customFields.wastagePercent !== null
        ? Number(customFields.wastagePercent)
        : Number(settings.defaultWastagePercent ?? 0);

    return computeJewelleryPriceBreakdown({
      productVariantId: String(variant.id),
      currencyCode: rate.currencyCode,
      metalType,
      purity: rate.purity,
      netWeightGrams,
      ratePerGram: Number(rate.ratePerGram),
      makingChargeType: settings.makingChargeType,
      makingChargeValue: Number(settings.makingChargeValue),
      wastagePercent,
      customMakingCharge: customMakingMajor,
      stoneValue: stoneValueMajor,
      enableGovtVat: Boolean(settings.enableGovtVat),
      govtVatRate: Number(settings.govtVatRate),
      enableSplitTax: Boolean(settings.enableSplitTax),
      makingChargeTaxRate: Number(settings.makingChargeTaxRate ?? 0),
      vatPricingMode: settings.vatPricingMode,
      minorUnitFactor: this.minorUnitFactor,
      effectiveDate: rate.effectiveDate ?? settings.effectiveDate,
      circularNote: rate.circularNote ?? settings.circularNote,
    });
  }

  /**
   * Compute full BAJUS price breakdown by `ProductVariant` ID.
   */
  async computeForVariantId(
    ctx: RequestContext,
    productVariantId: string,
  ): Promise<JewelleryPriceBreakdown | null> {
    const repo = this.connection.getRepository(ctx, ProductVariant);
    const variant = await repo.findOne({ where: { id: productVariantId } });
    if (!variant) {
      return null;
    }
    return this.computeForVariant(ctx, variant);
  }

  /**
   * Recalculates and persists `ProductVariantPrice` records for every jewellery
   * variant in the current channel so storefront listings/search indexes match live BAJUS rates.
   */
  async syncCatalogPrices(
    ctx: RequestContext,
    dryRun = false,
  ): Promise<SyncCatalogPricesResult> {
    const variantRepo = this.connection.getRepository(ctx, ProductVariant);
    const priceRepo = this.connection.getRepository(ctx, ProductVariantPrice);

    const variants = await variantRepo.find({
      where: { deletedAt: undefined },
      relations: { productVariantPrices: true },
    });

    const updatedVariantIds: string[] = [];
    let skipped = 0;

    for (const variant of variants) {
      const breakdown = await this.computeForVariant(ctx, variant);
      if (!breakdown) {
        skipped++;
        continue;
      }

      const channelPrice = variant.productVariantPrices?.find(
        (p) =>
          String(p.channelId) === String(ctx.channelId) &&
          p.currencyCode === ctx.currencyCode,
      );

      if (!channelPrice) {
        skipped++;
        continue;
      }

      if (channelPrice.price !== breakdown.totalPriceMinorUnits) {
        if (!dryRun) {
          channelPrice.price = breakdown.totalPriceMinorUnits;
          await priceRepo.save(channelPrice);
        }
        updatedVariantIds.push(String(variant.id));
      } else {
        skipped++;
      }
    }

    return {
      dryRun,
      totalScanned: variants.length,
      totalUpdated: updatedVariantIds.length,
      skipped,
      updatedVariantIds,
    };
  }

  /**
   * Historical Order Rate Protection:
   * Snapshots the exact live metal rate, purity, net weight, making charge,
   * stone value, and VAT amount onto every eligible `OrderLine.customFields`.
   */
  async snapshotOrderLines(ctx: RequestContext, order: Order): Promise<number> {
    const lineRepo = this.connection.getRepository(ctx, OrderLine);
    const lines = await lineRepo.find({
      where: { order: { id: order.id } },
      relations: { productVariant: true },
    });

    let snapshotted = 0;

    for (const line of lines) {
      if (!line.productVariant) continue;

      const existing = (line.customFields ?? {}) as Record<string, unknown>;
      // Preserve existing snapshot once frozen so later transitions never overwrite it.
      if (existing.snapshotPurity && existing.snapshotRatePerGram) {
        continue;
      }

      const breakdown = await this.computeForVariant(ctx, line.productVariant);
      if (!breakdown) continue;

      line.customFields = {
        ...existing,
        snapshotCurrencyCode: breakdown.currencyCode,
        snapshotMetalType: breakdown.metalType,
        snapshotPurity: breakdown.purity,
        snapshotNetWeightGrams: breakdown.netWeightGrams,
        snapshotRatePerGram: Math.round(
          breakdown.ratePerGram * this.minorUnitFactor,
        ),
        snapshotRatePerBhori: Math.round(
          breakdown.ratePerBhori * this.minorUnitFactor,
        ),
        snapshotMetalValue: Math.round(
          breakdown.metalValue * this.minorUnitFactor,
        ),
        snapshotWastageValue: Math.round(
          breakdown.wastageValue * this.minorUnitFactor,
        ),
        snapshotMakingCharge: Math.round(
          breakdown.makingCharge * this.minorUnitFactor,
        ),
        snapshotStoneValue: Math.round(
          breakdown.stoneValue * this.minorUnitFactor,
        ),
        snapshotVatRate: breakdown.vatRate,
        snapshotVatAmount: Math.round(
          breakdown.vatAmount * this.minorUnitFactor,
        ),
        snapshotTotalPrice: breakdown.totalPriceMinorUnits,
        snapshotEffectiveDate: breakdown.effectiveDate ?? null,
      } as OrderLine['customFields'];

      await lineRepo.save(line);
      snapshotted++;
    }

    return snapshotted;
  }
}
