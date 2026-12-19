import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import {
  EventBus,
  Logger,
  OrderStateTransitionEvent,
} from '@vendure/core';
import { filter } from 'rxjs/operators';
import { JEWELLERY_PRICE_PLUGIN_OPTIONS } from '../constants';
import { JewelleryPricePluginOptions } from '../types';
import { JewelleryPricingService } from './jewellery-pricing.service';

const DEFAULT_SNAPSHOT_STATES = [
  'ArrangingPayment',
  'PaymentAuthorized',
  'PaymentSettled',
];
const LOGGER_CTX = 'JewelleryPricePlugin';

/**
 * Listens to `OrderStateTransitionEvent` via Vendure's EventBus and freezes
 * the exact live BAJUS metal rate breakdown onto eligible OrderLines so future
 * rate updates never alter historical invoices.
 */
@Injectable()
export class OrderSnapshotSubscriber implements OnApplicationBootstrap {
  constructor(
    private eventBus: EventBus,
    private pricingService: JewelleryPricingService,
    @Inject(JEWELLERY_PRICE_PLUGIN_OPTIONS)
    private options: JewelleryPricePluginOptions,
  ) {}

  onApplicationBootstrap(): void {
    if (this.options.enableOrderSnapshotting === false) {
      return;
    }

    const triggerStates = new Set(
      this.options.snapshotOnOrderStates ?? DEFAULT_SNAPSHOT_STATES,
    );

    this.eventBus
      .ofType(OrderStateTransitionEvent)
      .pipe(filter((event) => triggerStates.has(event.toState)))
      .subscribe(async (event) => {
        try {
          const count = await this.pricingService.snapshotOrderLines(
            event.ctx,
            event.order,
          );
          if (count > 0) {
            Logger.debug(
              `Snapshotted BAJUS metal rates for ${count} line(s) on order ${event.order.code}.`,
              LOGGER_CTX,
            );
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          Logger.error(
            `Failed to snapshot metal rates on order ${event.order.code}: ${msg}`,
            LOGGER_CTX,
          );
        }
      });
  }
}
