import {
  Injector,
  Order,
  OrderItemPriceCalculationStrategy,
  PriceCalculationResult,
  ProductVariant,
  RequestContext,
} from '@vendure/core';
import { JewelleryPricingService } from '../services/jewellery-pricing.service';

/**
 * Dynamically calculates unit prices for jewellery variants when added/adjusted
 * in an Order based on live BAJUS metal rates, net weight, making charge, stone
 * value, and NBR VAT.
 *
 * Non-jewellery variants (without positive `customFields.netWeightGrams`) fall
 * back seamlessly to their standard Vendure variant price.
 */
export class JewelleryOrderItemPriceStrategy
  implements OrderItemPriceCalculationStrategy
{
  private pricingService!: JewelleryPricingService;

  init(injector: Injector): void {
    this.pricingService = injector.get(JewelleryPricingService);
  }

  async calculateUnitPrice(
    ctx: RequestContext,
    productVariant: ProductVariant,
    _orderLineCustomFields: { [key: string]: unknown },
    _order: Order,
    _quantity: number,
  ): Promise<PriceCalculationResult> {
    const breakdown = await this.pricingService.computeForVariant(
      ctx,
      productVariant,
    );

    if (breakdown) {
      return {
        price: breakdown.totalPriceMinorUnits,
        priceIncludesTax: breakdown.priceIncludesTax,
      };
    }

    return {
      price: productVariant.listPrice,
      priceIncludesTax: productVariant.listPriceIncludesTax,
    };
  }
}
