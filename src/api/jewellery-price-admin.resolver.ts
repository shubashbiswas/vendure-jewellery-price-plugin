import {
  Args,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import {
  Allow,
  Ctx,
  Job,
  Permission,
  RequestContext,
  Transaction,
} from '@vendure/core';
import { manageJewelleryPricesPermission } from '../constants';
import { JewelleryPriceSettings } from '../entities/jewellery-price-settings.entity';
import { MetalRateHistory } from '../entities/metal-rate-history.entity';
import { MetalRate } from '../entities/metal-rate.entity';
import {
  JewelleryCatalogSyncService,
  SyncCatalogJobData,
} from '../services/jewellery-catalog-sync.service';
import { JewelleryPriceSettingsService } from '../services/jewellery-price-settings.service';
import { JewelleryPricingService } from '../services/jewellery-pricing.service';
import { MetalRateService } from '../services/metal-rate.service';
import {
  BengaliWeightInput,
  JewelleryPriceBreakdown,
  MetalType,
  SyncCatalogPricesResult,
  UpdateJewelleryPriceSettingsInput,
  UpdateJewelleryVariantSpecsInput,
  UpdateMetalRateInput,
  WeightUnit,
} from '../types';
import {
  convertBanglaUnitsToGrams,
  convertWeightToGrams,
} from '../utils/pricing-math';

@Resolver('MetalRate')
export class MetalRateFieldResolver {
  constructor(private metalRateService: MetalRateService) {}

  @ResolveField('ratePerBhori')
  ratePerBhori(@Parent() metalRate: MetalRate): number {
    return this.metalRateService.getRatePerBhori(metalRate);
  }

  @ResolveField('ratePer10Grams')
  ratePer10Grams(@Parent() metalRate: MetalRate): number {
    return this.metalRateService.getRatePer10Grams(metalRate);
  }

  @ResolveField('ratePerTroyOz')
  ratePerTroyOz(@Parent() metalRate: MetalRate): number {
    return this.metalRateService.getRatePerTroyOz(metalRate);
  }
}

@Resolver()
export class JewelleryPriceAdminResolver {
  constructor(
    private metalRateService: MetalRateService,
    private settingsService: JewelleryPriceSettingsService,
    private pricingService: JewelleryPricingService,
    private catalogSyncService: JewelleryCatalogSyncService,
  ) {}

  @Query()
  @Allow(manageJewelleryPricesPermission.Permission, Permission.ReadCatalog)
  metalRates(
    @Ctx() ctx: RequestContext,
    @Args('onlyActive') onlyActive?: boolean,
    @Args('currencyCode') currencyCode?: string,
  ): Promise<MetalRate[]> {
    return this.metalRateService.findAll(
      ctx,
      Boolean(onlyActive),
      currencyCode,
    );
  }

  @Query()
  @Allow(manageJewelleryPricesPermission.Permission, Permission.ReadCatalog)
  metalRate(
    @Ctx() ctx: RequestContext,
    @Args('id') id: string,
  ): Promise<MetalRate | null> {
    return this.metalRateService.findOne(ctx, id);
  }

  @Query()
  @Allow(manageJewelleryPricesPermission.Permission, Permission.ReadCatalog)
  metalRateHistory(
    @Ctx() ctx: RequestContext,
    @Args('currencyCode') currencyCode?: string,
    @Args('metalType') metalType?: MetalType,
    @Args('purity') purity?: string,
    @Args('take') take?: number,
  ): Promise<MetalRateHistory[]> {
    return this.metalRateService.findHistory(ctx, {
      currencyCode,
      metalType,
      purity,
      take,
    });
  }

  @Query()
  @Allow(manageJewelleryPricesPermission.Permission, Permission.ReadCatalog)
  jewelleryPriceSettings(
    @Ctx() ctx: RequestContext,
    @Args('currencyCode') currencyCode?: string,
  ): Promise<JewelleryPriceSettings> {
    return this.settingsService.getSettings(ctx, currencyCode);
  }

  @Query()
  @Allow(manageJewelleryPricesPermission.Permission, Permission.ReadCatalog)
  allJewelleryPriceSettings(
    @Ctx() ctx: RequestContext,
  ): Promise<JewelleryPriceSettings[]> {
    return this.settingsService.findAll(ctx);
  }

  @Query()
  @Allow(manageJewelleryPricesPermission.Permission, Permission.ReadCatalog)
  jewelleryPriceBreakdown(
    @Ctx() ctx: RequestContext,
    @Args('productVariantId') productVariantId: string,
  ): Promise<JewelleryPriceBreakdown | null> {
    return this.pricingService.computeForVariantId(ctx, productVariantId);
  }

  @Query()
  @Allow(Permission.Authenticated)
  jewelleryFacetValueCode(): string | null {
    return this.pricingService.getJewelleryFacetValueCode();
  }

  @Query()
  @Allow(Permission.Authenticated)
  convertBengaliWeightToGrams(
    @Args('input') input: BengaliWeightInput,
  ): number {
    return convertBanglaUnitsToGrams(input);
  }

  @Query()
  @Allow(Permission.Authenticated)
  convertWeightToGrams(
    @Args('value') value: number,
    @Args('unit') unit: WeightUnit,
  ): number {
    return convertWeightToGrams(value, unit);
  }

  @Mutation()
  @Transaction()
  @Allow(manageJewelleryPricesPermission.Permission)
  updateMetalRate(
    @Ctx() ctx: RequestContext,
    @Args('input') input: UpdateMetalRateInput,
  ): Promise<MetalRate> {
    return this.metalRateService.upsert(ctx, input);
  }

  @Mutation()
  @Transaction()
  @Allow(manageJewelleryPricesPermission.Permission)
  bulkUpdateMetalRates(
    @Ctx() ctx: RequestContext,
    @Args('input') input: UpdateMetalRateInput[],
  ): Promise<MetalRate[]> {
    return this.metalRateService.bulkUpsert(ctx, input);
  }

  @Mutation()
  @Transaction()
  @Allow(manageJewelleryPricesPermission.Permission)
  updateJewelleryPriceSettings(
    @Ctx() ctx: RequestContext,
    @Args('input') input: UpdateJewelleryPriceSettingsInput,
  ): Promise<JewelleryPriceSettings> {
    return this.settingsService.updateSettings(ctx, input);
  }

  @Mutation()
  @Transaction()
  @Allow(manageJewelleryPricesPermission.Permission)
  updateJewelleryVariantSpecs(
    @Ctx() ctx: RequestContext,
    @Args('input') input: UpdateJewelleryVariantSpecsInput,
  ): Promise<JewelleryPriceBreakdown | null> {
    return this.pricingService.updateVariantJewellerySpecs(ctx, input);
  }

  @Mutation()
  @Transaction()
  @Allow(manageJewelleryPricesPermission.Permission)
  syncJewelleryCatalogPrices(
    @Ctx() ctx: RequestContext,
    @Args('dryRun') dryRun?: boolean,
  ): Promise<SyncCatalogPricesResult> {
    return this.pricingService.syncCatalogPrices(ctx, Boolean(dryRun));
  }

  @Mutation()
  @Allow(manageJewelleryPricesPermission.Permission)
  queueJewelleryCatalogSync(
    @Ctx() ctx: RequestContext,
    @Args('dryRun') dryRun?: boolean,
  ): Promise<Job<SyncCatalogJobData>> {
    return this.catalogSyncService.queueCatalogPriceSync(ctx, Boolean(dryRun));
  }
}
