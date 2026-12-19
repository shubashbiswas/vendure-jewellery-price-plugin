import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  Job,
  JobQueue,
  JobQueueService,
  Logger,
  RequestContext,
  SerializedRequestContext,
} from '@vendure/core';
import { SyncCatalogPricesResult } from '../types';
import { JewelleryPricingService } from './jewellery-pricing.service';

const LOGGER_CTX = 'JewelleryPricePlugin';

export interface SyncCatalogJobData {
  ctx: SerializedRequestContext;
  dryRun: boolean;
}

/**
 * Manages background catalog price synchronization via Vendure's `JobQueueService`.
 *
 * Uses JSON-serializable job data (`SerializedRequestContext` + `dryRun`) so it
 * works seamlessly across both `DefaultJobQueuePlugin` (SQL) and `BullMQJobQueuePlugin` (Redis).
 */
@Injectable()
export class JewelleryCatalogSyncService implements OnModuleInit {
  private jobQueue!: JobQueue<SyncCatalogJobData>;

  constructor(
    private jobQueueService: JobQueueService,
    private pricingService: JewelleryPricingService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.jobQueue = await this.jobQueueService.createQueue({
      name: 'jewellery-catalog-sync',
      process: async (job): Promise<SyncCatalogPricesResult> => {
        const ctx = RequestContext.deserialize(job.data.ctx);
        Logger.info(
          `Starting jewellery catalog price sync job #${job.id} (dryRun=${job.data.dryRun})`,
          LOGGER_CTX,
        );

        const result = await this.pricingService.syncCatalogPrices(
          ctx,
          Boolean(job.data.dryRun),
        );

        job.setProgress(100);
        Logger.info(
          `Finished jewellery catalog price sync job #${job.id}: scanned=${result.totalScanned}, updated=${result.totalUpdated}, skipped=${result.skipped}`,
          LOGGER_CTX,
        );

        return result;
      },
    });
  }

  /**
   * Enqueue a background catalog price sync job for the active channel & currency.
   */
  async queueCatalogPriceSync(
    ctx: RequestContext,
    dryRun = false,
  ): Promise<Job<SyncCatalogJobData>> {
    return this.jobQueue.add(
      {
        ctx: ctx.serialize(),
        dryRun,
      },
      { retries: 2 },
    );
  }
}
