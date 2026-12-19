import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';
import { JewelleryPriceSettings } from '../entities/jewellery-price-settings.entity';
import { MetalRate } from '../entities/metal-rate.entity';
import { JewelleryPriceSettingsService } from '../services/jewellery-price-settings.service';
import { JewelleryPricingService } from '../services/jewellery-pricing.service';
import { MetalRateService } from '../services/metal-rate.service';
import {
  BengaliWeightInput,
  JewelleryPriceBreakdown,
  WeightUnit,
} from '../types';
import {
  convertBanglaUnitsToGrams,
  convertWeightToGrams,
} from '../utils/pricing-math';

@Resolver()
export class JewelleryPriceShopResolver {
  constructor(
    private metalRateService: MetalRateService,
    private settingsService: JewelleryPriceSettingsService,
    private pricingService: JewelleryPricingService,
  ) {}

  @Query()
  @Allow(Permission.Public)
  bajusRates(
    @Ctx() ctx: RequestContext,
    @Args('currencyCode') currencyCode?: string,
  ): Promise<MetalRate[]> {
    return this.metalRateService.findAll(
      ctx,
      true,
      currencyCode ?? ctx.currencyCode,
    );
  }

  @Query()
  @Allow(Permission.Public)
  metalRates(
    @Ctx() ctx: RequestContext,
    @Args('currencyCode') currencyCode?: string,
    @Args('onlyActive') onlyActive = true,
  ): Promise<MetalRate[]> {
    return this.metalRateService.findAll(
      ctx,
      Boolean(onlyActive),
      currencyCode ?? ctx.currencyCode,
    );
  }

  @Query()
  @Allow(Permission.Public)
  jewelleryPriceSettings(
    @Ctx() ctx: RequestContext,
    @Args('currencyCode') currencyCode?: string,
  ): Promise<JewelleryPriceSettings> {
    return this.settingsService.getSettings(
      ctx,
      currencyCode ?? ctx.currencyCode,
    );
  }

  @Query()
  @Allow(Permission.Public)
  jewelleryPriceBreakdown(
    @Ctx() ctx: RequestContext,
    @Args('productVariantId') productVariantId: string,
  ): Promise<JewelleryPriceBreakdown | null> {
    return this.pricingService.computeForVariantId(ctx, productVariantId);
  }

  @Query()
  @Allow(Permission.Public)
  convertBengaliWeightToGrams(
    @Args('input') input: BengaliWeightInput,
  ): number {
    return convertBanglaUnitsToGrams(input);
  }

  @Query()
  @Allow(Permission.Public)
  convertWeightToGrams(
    @Args('value') value: number,
    @Args('unit') unit: WeightUnit,
  ): number {
    return convertWeightToGrams(value, unit);
  }
}
