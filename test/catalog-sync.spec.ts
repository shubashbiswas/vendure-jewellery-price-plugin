import { JobQueueService, RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { JewelleryCatalogSyncService } from '../src/services/jewellery-catalog-sync.service';
import { JewelleryPricingService } from '../src/services/jewellery-pricing.service';

describe('JewelleryCatalogSyncService (JobQueue)', () => {
  it('registers the jewellery-catalog-sync queue and enqueues serializable jobs', async () => {
    const fakeJob = {
      id: 'job-1',
      queueName: 'jewellery-catalog-sync',
      state: 'PENDING',
      setProgress: vi.fn(),
    };

    let capturedProcessor: ((job: any) => Promise<any>) | undefined;
    const addMock = vi.fn().mockResolvedValue(fakeJob);

    const mockJobQueueService = {
      createQueue: vi.fn().mockImplementation(async (opts: any) => {
        capturedProcessor = opts.process;
        return { add: addMock };
      }),
    } as unknown as JobQueueService;

    const mockPricingService = {
      syncCatalogPrices: vi.fn().mockResolvedValue({
        dryRun: false,
        totalScanned: 10,
        totalUpdated: 4,
        skipped: 6,
        updatedVariantIds: ['1', '2', '3', '4'],
      }),
    } as unknown as JewelleryPricingService;

    const service = new JewelleryCatalogSyncService(
      mockJobQueueService,
      mockPricingService,
    );

    await service.onModuleInit();

    expect(mockJobQueueService.createQueue).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'jewellery-catalog-sync' }),
    );
    expect(typeof capturedProcessor).toBe('function');

    const serializedCtx = { _channel: { id: '1' } };
    const fakeCtx = {
      serialize: () => serializedCtx,
    } as unknown as RequestContext;

    const queued = await service.queueCatalogPriceSync(fakeCtx, false);
    expect(queued).toBe(fakeJob);
    expect(addMock).toHaveBeenCalledWith(
      { ctx: serializedCtx, dryRun: false },
      { retries: 2 },
    );

    // Verify processor deserializes RequestContext and delegates to pricingService
    const deserializeSpy = vi
      .spyOn(RequestContext, 'deserialize')
      .mockReturnValue(fakeCtx);

    const result = await capturedProcessor!({
      id: 'job-1',
      data: { ctx: serializedCtx, dryRun: false },
      setProgress: fakeJob.setProgress,
    });

    expect(deserializeSpy).toHaveBeenCalledWith(serializedCtx);
    expect(mockPricingService.syncCatalogPrices).toHaveBeenCalledWith(
      fakeCtx,
      false,
    );
    expect(fakeJob.setProgress).toHaveBeenCalledWith(100);
    expect(result.totalUpdated).toBe(4);

    deserializeSpy.mockRestore();
  });
});
