import {
  Injector,
  PriceCalculationResult,
  ProductVariantPriceCalculationArgs,
  ProductVariantPriceCalculationStrategy,
} from '@vendure/core';
import { JewelleryPricingService } from '../services/jewellery-pricing.service';

/**
 * Dynamically calculates catalog-level ProductVariant prices based on live
 * BAJUS metal rates, net weight, making charges, stone value, and NBR VAT.
 *
 * Non-jewellery variants fall back to their default `inputPrice`.
 */
export class JewelleryVariantPriceStrategy
  implements ProductVariantPriceCalculationStrategy
{
  private pricingService!: JewelleryPricingService;

  init(injector: Injector): void {
    this.pricingService = injector.get(JewelleryPricingService);
  }

  async calculate(
    args: ProductVariantPriceCalculationArgs,
  ): Promise<PriceCalculationResult> {
    const breakdown = await this.pricingService.computeForVariant(
      args.ctx,
      args.productVariant,
    );

    if (breakdown) {
      return {
        price: breakdown.totalPriceMinorUnits,
        priceIncludesTax: breakdown.priceIncludesTax,
      };
    }

    return {
      price: args.inputPrice,
      priceIncludesTax: args.ctx.channel.pricesIncludeTax,
    };
  }
}
