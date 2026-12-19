import { VendureConfig } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import {
  JewelleryCatalogSyncService,
  JewelleryOrderItemPriceStrategy,
  JewelleryPricePlugin,
  JewelleryVariantPriceStrategy,
  manageJewelleryPricesPermission,
} from '../src';

describe('JewelleryPricePlugin', () => {
  it('stores options passed via static init() without reading process.env', () => {
    const initialized = JewelleryPricePlugin.init({
      defaultCurrencyCode: 'BDT',
      seedDefaults: false,
      enableOrderSnapshotting: true,
      minorUnitFactor: 100,
    });

    expect(initialized).toBe(JewelleryPricePlugin);
    expect(JewelleryPricePlugin.options.defaultCurrencyCode).toBe('BDT');
    expect(JewelleryPricePlugin.options.seedDefaults).toBe(false);
    expect(JewelleryPricePlugin.options.minorUnitFactor).toBe(100);
  });

  it('registers permission, customFields, and strategies via @VendurePlugin metadata', () => {
    const metadata = Reflect.getMetadata(
      'configuration',
      JewelleryPricePlugin,
    ) as ((config: VendureConfig) => VendureConfig) | undefined;

    expect(typeof metadata).toBe('function');

    const baseConfig = {
      authOptions: { customPermissions: [] },
      customFields: { ProductVariant: [], OrderLine: [] },
      orderOptions: {},
      catalogOptions: {},
    } as unknown as VendureConfig;

    const updated = metadata!(baseConfig);

    expect(updated.authOptions.customPermissions).toContain(
      manageJewelleryPricesPermission,
    );

    const variantFieldNames = (updated.customFields.ProductVariant ?? []).map(
      (f) => f.name,
    );
    expect(variantFieldNames).toEqual(
      expect.arrayContaining([
        'metalType',
        'goldPurity',
        'netWeightGrams',
        'grossWeight',
        'stoneWeight',
        'stoneValue',
        'customMakingCharge',
        'hallmarkCert',
      ]),
    );

    const orderLineFieldNames = (updated.customFields.OrderLine ?? []).map(
      (f) => f.name,
    );
    expect(orderLineFieldNames).toEqual(
      expect.arrayContaining([
        'snapshotMetalType',
        'snapshotPurity',
        'snapshotNetWeightGrams',
        'snapshotRatePerGram',
        'snapshotRatePerBhori',
        'snapshotMetalValue',
        'snapshotMakingCharge',
        'snapshotStoneValue',
        'snapshotVatRate',
        'snapshotVatAmount',
        'snapshotTotalPrice',
        'snapshotEffectiveDate',
      ]),
    );

    expect(updated.orderOptions?.orderItemPriceCalculationStrategy).toBeInstanceOf(
      JewelleryOrderItemPriceStrategy,
    );
    expect(
      updated.catalogOptions?.productVariantPriceCalculationStrategy,
    ).toBeInstanceOf(JewelleryVariantPriceStrategy);
  });

  it('registers dashboard UI extension path on @VendurePlugin metadata', () => {
    const dashboardPath = Reflect.getMetadata(
      'dashboard',
      JewelleryPricePlugin,
    );
    expect(dashboardPath).toBe('./dashboard/index.tsx');
  });

  it('creates and enqueues background catalog sync jobs via JobQueueService', async () => {
    let capturedProcess:
      | ((job: {
          id: string;
          data: { ctx: Record<string, unknown>; dryRun: boolean };
          setProgress: (p: number) => void;
        }) => Promise<unknown>)
      | undefined;

    const addMock = vi.fn().mockResolvedValue({
      id: 'job-42',
      state: 'PENDING',
      queueName: 'jewellery-catalog-sync',
    });

    const jobQueueService = {
      createQueue: vi.fn().mockImplementation(async (cfg) => {
        capturedProcess = cfg.process;
        return { add: addMock };
      }),
    };

    const pricingService = {
      syncCatalogPrices: vi.fn().mockResolvedValue({
        dryRun: true,
        totalScanned: 5,
        totalUpdated: 3,
        skipped: 2,
        updatedVariantIds: ['1', '2', '3'],
      }),
    };

    const service = new JewelleryCatalogSyncService(
      jobQueueService as never,
      pricingService as never,
    );
    await service.onModuleInit();

    expect(jobQueueService.createQueue).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'jewellery-catalog-sync' }),
    );

    const fakeCtx = {
      serialize: () => ({ _apiType: 'admin', _channel: { code: '__default_channel__' } }),
    };
    const job = await service.queueCatalogPriceSync(fakeCtx as never, true);

    expect(job.id).toBe('job-42');
    expect(addMock).toHaveBeenCalledWith(
      {
        ctx: { _apiType: 'admin', _channel: { code: '__default_channel__' } },
        dryRun: true,
      },
      { retries: 2 },
    );
    expect(typeof capturedProcess).toBe('function');
  });
});
