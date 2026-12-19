import { describe, expect, it, vi } from 'vitest';
import { MetalRateService } from '../src/services/metal-rate.service';

function createMockService(options: Record<string, unknown> = {}) {
  const savedHistory: any[] = [];
  let storedRate: any = {
    id: 1,
    metalType: 'Gold',
    purity: '22K',
    displayName: '22 Karat Gold',
    purityLabel: '91.6%',
    ratePerGram: 12302,
    currencyCode: 'BDT',
    effectiveDate: '2026-12-19',
    circularNote: 'Initial',
    isActive: true,
  };

  const rateRepo = {
    findOne: vi.fn(async ({ where }: any) => {
      if (
        storedRate &&
        where.metalType === storedRate.metalType &&
        where.purity === storedRate.purity &&
        where.currencyCode === storedRate.currencyCode
      ) {
        return { ...storedRate };
      }
      return null;
    }),
    create: vi.fn((data: any) => ({ ...data })),
    save: vi.fn(async (data: any) => {
      storedRate = { id: data.id ?? 2, ...data };
      return storedRate;
    }),
  };

  const historyRepo = {
    create: vi.fn((data: any) => ({ ...data })),
    save: vi.fn(async (data: any) => {
      savedHistory.push(data);
      return data;
    }),
  };

  const connection = {
    getRepository: vi.fn((_ctx: any, entity: any) =>
      entity?.name === 'MetalRateHistory' ? historyRepo : rateRepo,
    ),
  };

  const service = new MetalRateService(
    connection as any,
    {} as any,
    options as any,
  );

  return { service, savedHistory };
}

const ctx = { activeUserId: '7' } as any;

describe('MetalRateHistory recording rules', () => {
  it('skips recording when ratePerGram is unchanged (even if note/date changes)', async () => {
    const { service, savedHistory } = createMockService();
    await service.upsert(ctx, {
      metalType: 'Gold',
      purity: '22K',
      currencyCode: 'BDT',
      ratePerGram: 12302,
      effectiveDate: '2026-12-20',
      circularNote: 'Updated note only',
    });
    expect(savedHistory).toHaveLength(0);
  });

  it('records exactly one row when ratePerGram changes', async () => {
    const { service, savedHistory } = createMockService();
    await service.upsert(ctx, {
      metalType: 'Gold',
      purity: '22K',
      currencyCode: 'BDT',
      ratePerGram: 12502,
    });
    expect(savedHistory).toHaveLength(1);
    expect(savedHistory[0].previousRatePerGram).toBe(12302);
    expect(savedHistory[0].newRatePerGram).toBe(12502);
    expect(savedHistory[0].deltaPerGram).toBe(200);
    expect(savedHistory[0].changedByUserId).toBe('7');
  });

  it('stops recording when enableRateHistory is false', async () => {
    const { service, savedHistory } = createMockService({
      enableRateHistory: false,
    });
    await service.upsert(ctx, {
      metalType: 'Gold',
      purity: '22K',
      currencyCode: 'BDT',
      ratePerGram: 13000,
    });
    expect(savedHistory).toHaveLength(0);
  });

  it('respects allowedCurrencies for single-region deployments', async () => {
    const { service, savedHistory } = createMockService({
      allowedCurrencies: ['BDT'],
    });
    await service.upsert(ctx, {
      metalType: 'Gold',
      purity: '22K',
      currencyCode: 'INR',
      ratePerGram: 7400,
    });
    expect(savedHistory).toHaveLength(0);

    await service.upsert(ctx, {
      metalType: 'Gold',
      purity: '22K',
      currencyCode: 'BDT',
      ratePerGram: 12400,
    });
    expect(savedHistory).toHaveLength(1);
    expect(savedHistory[0].currencyCode).toBe('BDT');
  });
});
