import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import {
  EntityNotFoundError,
  Facet,
  FacetService,
  FacetValue,
  FacetValueService,
  Logger,
  Order,
  OrderLine,
  ProductVariant,
  ProductVariantPrice,
  RequestContext,
  RequestContextService,
  TransactionalConnection,
  UserInputError,
} from '@vendure/core';
import { JEWELLERY_PRICE_PLUGIN_OPTIONS } from '../constants';
import {
  JewelleryCustomFieldValues,
  JewelleryPriceBreakdown,
  JewelleryPricePluginOptions,
  MetalType,
  SyncCatalogPricesResult,
  UpdateJewelleryVariantSpecsInput,
} from '../types';
import { computeJewelleryPriceBreakdown } from '../utils/pricing-math';
import { validateJewelleryCustomFields } from '../utils/validation';
import { JewelleryPriceSettingsService } from './jewellery-price-settings.service';
import { MetalRateService } from './metal-rate.service';

@Injectable()
export class JewelleryPricingService implements OnApplicationBootstrap {
  constructor(
    private connection: TransactionalConnection,
    private metalRateService: MetalRateService,
    private settingsService: JewelleryPriceSettingsService,
    private facetService: FacetService,
    private facetValueService: FacetValueService,
    private requestContextService: RequestContextService,
    @Inject(JEWELLERY_PRICE_PLUGIN_OPTIONS)
    private options: JewelleryPricePluginOptions,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const gateCode = this.getJewelleryFacetValueCode();
    if (!gateCode || this.options.seedDefaults === false) {
      return;
    }
    try {
      const ctx = await this.requestContextService.create({ apiType: 'admin' });
      const fvRepo = this.connection.getRepository(ctx, FacetValue);
      const existing = await fvRepo.findOne({
        where: { code: gateCode.toLowerCase() },
      });
      if (!existing) {
        const displayName =
          gateCode.charAt(0).toUpperCase() + gateCode.slice(1).toLowerCase();
        await this.ensureFacetValue(
          ctx,
          'product-type',
          'Product Type',
          displayName,
        );
        Logger.info(
          `Auto-seeded "${displayName}" gate facet value (code: ${gateCode}).`,
          'JewelleryPricePlugin',
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      Logger.warn(
        `Skipped jewellery gate facet seeding: ${msg}`,
        'JewelleryPricePlugin',
      );
    }
  }

  private resolveCurrencyOverride(
    jsonMap: string | null | undefined,
    currencyCode: string,
  ): number | null {
    if (!jsonMap) return null;
    try {
      const parsed = JSON.parse(jsonMap) as Record<string, unknown>;
      const raw = parsed?.[currencyCode.toUpperCase()];
      if (raw !== undefined && raw !== null && Number.isFinite(Number(raw))) {
        return Number(raw);
      }
    } catch {
      // Ignore malformed JSON map and fall back to default field.
    }
    return null;
  }

  getJewelleryFacetValueCode(): string | null {
    const code = this.options.jewelleryFacetValueCode?.trim();
    return code ? code : null;
  }

  private get minorUnitFactor(): number {
    return this.options.minorUnitFactor ?? 100;
  }

  /**
   * Compute full metal price breakdown for a `ProductVariant` entity instance.
   * Returns `null` unless `customFields.isJewellery === true`, the metal/purity
   * combination is valid, `netWeightGrams > 0`, and an active rate exists.
   */
  async computeForVariant(
    ctx: RequestContext,
    variant: ProductVariant,
  ): Promise<JewelleryPriceBreakdown | null> {
    const customFields = (variant.customFields ??
      {}) as JewelleryCustomFieldValues;

    // Explicit opt-in gate: non-jewellery variants never trigger dynamic metal pricing
    if (customFields.isJewellery !== true) {
      return null;
    }

    const validationError = validateJewelleryCustomFields(customFields);
    if (validationError) {
      return null;
    }

    const netWeightGrams = Number(customFields.netWeightGrams);
    const metalType = (customFields.metalType ?? '').trim() as MetalType;
    const purity = (customFields.goldPurity ?? '').trim();

    const rate = await this.metalRateService.findByMetalAndPurity(
      ctx,
      metalType,
      purity,
      ctx.currencyCode,
    );
    if (!rate) {
      return null;
    }

    const settings = await this.settingsService.getSettings(
      ctx,
      rate.currencyCode,
    );

    // Custom fields store monetary values in minor units for Vendure consistency.
    const stoneOverrideMinor = this.resolveCurrencyOverride(
      customFields.stoneValueByCurrency,
      rate.currencyCode,
    );
    const stoneValueRaw =
      stoneOverrideMinor !== null
        ? stoneOverrideMinor
        : customFields.stoneValue;
    const stoneValueMajor =
      stoneValueRaw !== undefined && stoneValueRaw !== null
        ? Number(stoneValueRaw) / this.minorUnitFactor
        : 0;

    const makingOverrideMinor = this.resolveCurrencyOverride(
      customFields.customMakingChargeByCurrency,
      rate.currencyCode,
    );
    const customMakingRaw =
      makingOverrideMinor !== null
        ? makingOverrideMinor
        : customFields.customMakingCharge;
    const customMakingMajor =
      customMakingRaw !== undefined &&
      customMakingRaw !== null &&
      Number(customMakingRaw) > 0
        ? Number(customMakingRaw) / this.minorUnitFactor
        : null;
    const wastagePercent =
      customFields.wastagePercent !== undefined &&
      customFields.wastagePercent !== null
        ? Number(customFields.wastagePercent)
        : Number(settings.defaultWastagePercent ?? 0);

    const breakdown = computeJewelleryPriceBreakdown({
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

    if (!breakdown) {
      return null;
    }

    const buybackEligible = customFields.buybackEligible !== false;
    const rawDeduction =
      customFields.buybackDeductionPercent !== undefined &&
      customFields.buybackDeductionPercent !== null
        ? Number(customFields.buybackDeductionPercent)
        : 0;
    const deductionPercent = Math.min(100, Math.max(0, rawDeduction));
    const estimatedBuybackValue = buybackEligible
      ? Math.round(breakdown.metalValue * (1 - deductionPercent / 100) * 100) /
        100
      : undefined;

    return {
      ...breakdown,
      hallmarkCert: customFields.hallmarkCert ?? undefined,
      certifyingBody: customFields.certifyingBody ?? undefined,
      certificateUrl: customFields.certificateUrl ?? undefined,
      buybackEligible,
      buybackDeductionPercent: deductionPercent,
      estimatedBuybackValue,
    };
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
   * Safely assigns or clears jewellery specifications on a `ProductVariant`.
   * Rejects invalid or mismatched metal/purity combinations before saving.
   */
  async updateVariantJewellerySpecs(
    ctx: RequestContext,
    input: UpdateJewelleryVariantSpecsInput,
  ): Promise<JewelleryPriceBreakdown | null> {
    const variantRepo = this.connection.getRepository(ctx, ProductVariant);
    const variant = await variantRepo.findOne({
      where: { id: input.productVariantId },
      relations: { facetValues: { facet: true } },
    });
    if (!variant) {
      throw new EntityNotFoundError('ProductVariant', input.productVariantId);
    }

    const nextFields: JewelleryCustomFieldValues = {
      isJewellery: Boolean(input.isJewellery),
      metalType: input.isJewellery ? (input.metalType ?? null) : null,
      goldPurity: input.isJewellery ? (input.goldPurity ?? null) : null,
      netWeightGrams: input.isJewellery ? (input.netWeightGrams ?? null) : null,
      grossWeight: input.isJewellery ? (input.grossWeight ?? null) : null,
      stoneWeight: input.isJewellery ? (input.stoneWeight ?? null) : null,
      stoneValue: input.isJewellery ? (input.stoneValue ?? 0) : 0,
      stoneValueByCurrency: input.isJewellery
        ? (input.stoneValueByCurrency ?? null)
        : null,
      customMakingCharge: input.isJewellery
        ? (input.customMakingCharge ?? null)
        : null,
      customMakingChargeByCurrency: input.isJewellery
        ? (input.customMakingChargeByCurrency ?? null)
        : null,
      wastagePercent: input.isJewellery
        ? (input.wastagePercent ?? null)
        : null,
      hallmarkCert: input.isJewellery ? (input.hallmarkCert ?? null) : null,
      certifyingBody: input.isJewellery ? (input.certifyingBody ?? null) : null,
      certificateUrl: input.isJewellery ? (input.certificateUrl ?? null) : null,
      buybackEligible: input.isJewellery
        ? input.buybackEligible !== false
        : false,
      buybackDeductionPercent: input.isJewellery
        ? (input.buybackDeductionPercent ?? null)
        : null,
      hsnCode: input.isJewellery ? (input.hsnCode ?? null) : null,
    };

    const validationError = validateJewelleryCustomFields(nextFields);
    if (validationError) {
      throw new UserInputError(validationError);
    }

    variant.customFields = {
      ...(variant.customFields ?? {}),
      ...nextFields,
    } as ProductVariant['customFields'];

    if (this.options.syncFacetValues !== false) {
      await this.syncVariantMetalFacets(
        ctx,
        variant,
        Boolean(nextFields.isJewellery),
        nextFields.metalType ?? null,
        nextFields.goldPurity ?? null,
      );
    }

    await variantRepo.save(variant);
    return this.computeForVariant(ctx, variant);
  }

  private async ensureFacetValue(
    ctx: RequestContext,
    facetCode: string,
    facetName: string,
    valueName: string,
  ): Promise<FacetValue> {
    const facetRepo = this.connection.getRepository(ctx, Facet);
    let facet = await facetRepo.findOne({
      where: { code: facetCode },
      relations: { values: true },
    });
    if (!facet) {
      facet = await this.facetService.create(ctx, {
        code: facetCode,
        isPrivate: false,
        translations: [
          {
            languageCode: ctx.languageCode,
            name: facetName,
          },
        ],
      });
    }

    const valueCode = valueName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    const fvRepo = this.connection.getRepository(ctx, FacetValue);
    let existing = await fvRepo.findOne({
      where: { code: valueCode, facet: { id: facet.id } },
      relations: { facet: true },
    });
    if (!existing) {
      existing = await this.facetValueService.create(ctx, facet, {
        code: valueCode,
        translations: [
          {
            languageCode: ctx.languageCode,
            name: valueName.trim(),
          },
        ],
      });
      existing.facet = facet;
    }

    return existing;
  }

  private async syncVariantMetalFacets(
    ctx: RequestContext,
    variant: ProductVariant,
    isJewellery: boolean,
    metalType: string | null,
    goldPurity: string | null,
  ): Promise<void> {
    const managedFacetCodes = new Set(['metal', 'purity']);
    const retained = (variant.facetValues ?? []).filter(
      (fv) => !managedFacetCodes.has(fv.facet?.code ?? ''),
    );

    if (isJewellery && metalType && goldPurity) {
      const metalFv = await this.ensureFacetValue(
        ctx,
        'metal',
        'Metal',
        metalType,
      );
      const purityFv = await this.ensureFacetValue(
        ctx,
        'purity',
        'Purity',
        goldPurity,
      );
      variant.facetValues = [...retained, metalFv, purityFv];
    } else {
      variant.facetValues = retained;
    }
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

    const variants = ctx.channelId
      ? await variantRepo
          .createQueryBuilder('variant')
          .innerJoin('variant.channels', 'channel', 'channel.id = :channelId', {
            channelId: ctx.channelId,
          })
          .leftJoinAndSelect('variant.productVariantPrices', 'price')
          .where('variant.deletedAt IS NULL')
          .getMany()
      : await variantRepo.find({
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
        snapshotHallmarkCert: breakdown.hallmarkCert ?? null,
        snapshotCertifyingBody: breakdown.certifyingBody ?? null,
        snapshotCertificateUrl: breakdown.certificateUrl ?? null,
      } as OrderLine['customFields'];

      await lineRepo.save(line);
      snapshotted++;
    }

    return snapshotted;
  }
}
