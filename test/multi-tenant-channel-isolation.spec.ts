import { describe, expect, it, vi } from 'vitest';
import {
  buildSettingsKey,
  GLOBAL_CHANNEL_SCOPE,
  resolveChannelScope,
} from '../src/constants';
import { JewelleryPriceSettingsService } from '../src/services/jewellery-price-settings.service';
import { MetalRateService } from '../src/services/metal-rate.service';

function matchWhere(row: Record<string, any>, where?: Record<string, any>): boolean {
  if (!where) return true;
  return Object.entries(where).every(([k, v]) => row[k] === v);
}

function createInMemoryMultiTenantHarness() {
  const rates: any[] = [
    {
      id: '1',
      channelScope: GLOBAL_CHANNEL_SCOPE,
      metalType: 'Gold',
      purity: '22K',
      displayName: '22K Gold',
      purityLabel: '91.6%',
      ratePerGram: 12000,
      currencyCode: 'BDT',
      effectiveDate: '2026-12-25',
      circularNote: 'Platform BAJUS',
      isActive: true,
    },
  ];
  const settings: any[] = [
    {
      id: 's1',
      key: 'singleton',
      channelScope: GLOBAL_CHANNEL_SCOPE,
      currencyCode: null,
      makingChargeType: 'percentage',
      makingChargeValue: 12,
      defaultWastagePercent: 0,
      enableGovtVat: true,
      govtVatRate: 5,
      enableSplitTax: false,
      makingChargeTaxRate: 5,
      vatPricingMode: 'inclusive',
      currencySymbol: '৳',
      rateSourceLabel: 'BAJUS',
      taxLabel: 'NBR VAT',
      quoteUnit: 'bhori',
      enableRateHistory: true,
      allowedCurrencies: null,
    },
  ];
  const history: any[] = [];
  let seq = 10;

  const makeRepo = (store: any[]) => ({
    find: vi.fn(async ({ where }: any = {}) =>
      store.filter((r) => matchWhere(r, where)).map((r) => ({ ...r })),
    ),
    findOne: vi.fn(async ({ where }: any = {}) => {
      const hit = store.find((r) => matchWhere(r, where));
      return hit ? { ...hit } : null;
    }),
    create: vi.fn((data: any) => ({ ...data })),
    save: vi.fn(async (data: any) => {
      if (data.id) {
        const idx = store.findIndex((r) => r.id === data.id);
        if (idx >= 0) {
          store[idx] = { ...store[idx], ...data };
          return { ...store[idx] };
        }
      }
      const created = { id: String(++seq), ...data };
      store.push(created);
      return { ...created };
    }),
  });

  const rateRepo = makeRepo(rates);
  const settingsRepo = makeRepo(settings);
  const historyRepo = makeRepo(history);

  const connection = {
    getRepository: vi.fn((_ctx: any, entity: any) => {
      if (entity?.name === 'MetalRateHistory') return historyRepo;
      if (entity?.name === 'JewelleryPriceSettings') return settingsRepo;
      return rateRepo;
    }),
  };

  const options = { multiTenantMode: true, marketPreset: 'BD' as const };
  const metalRateService = new MetalRateService(connection as any, {} as any, options);
  const settingsService = new JewelleryPriceSettingsService(connection as any, {} as any, options);

  return { metalRateService, settingsService, rates, settings, history };
}

describe('Multi-tenant channel isolation (vendure-jewellery-price)', () => {
  it('resolves channel scopes and unique settings keys deterministically', () => {
    expect(resolveChannelScope({ channelId: '10', channel: { code: 'shop-a' } }, false)).toBe(
      GLOBAL_CHANNEL_SCOPE,
    );
    expect(resolveChannelScope({ channelId: '1', channel: { code: '__default_channel__' } }, true)).toBe(
      GLOBAL_CHANNEL_SCOPE,
    );
    expect(resolveChannelScope({ channelId: '10', channel: { code: 'shop-a' } }, true)).toBe('10');
    expect(buildSettingsKey('__global__', null)).toBe('singleton');
    expect(buildSettingsKey('__global__', 'bdt')).toBe('currency:BDT');
    expect(buildSettingsKey('10', null)).toBe('channel:10');
    expect(buildSettingsKey('10', 'bdt')).toBe('channel:10:currency:BDT');
  });

  it('isolates editable metal rates, history, and findOne IDOR checks per channel', async () => {
    const { metalRateService } = createInMemoryMultiTenantHarness();
    const ctxA = { channelId: '10', channel: { code: 'shop-a' }, activeUserId: 'a1' } as any;
    const ctxB = { channelId: '20', channel: { code: 'shop-b' }, activeUserId: 'b1' } as any;
    const ctxGlobal = { channelId: '1', channel: { code: '__default_channel__' } } as any;

    await metalRateService.seedChannelDefaults(ctxA, 'BDT');
    await metalRateService.seedChannelDefaults(ctxB, 'BDT');

    const updatedA = await metalRateService.upsert(ctxA, {
      metalType: 'Gold',
      purity: '22K',
      currencyCode: 'BDT',
      ratePerGram: 13500,
    });

    const rateA = await metalRateService.findByMetalAndPurity(ctxA, 'Gold', '22K', 'BDT');
    const rateB = await metalRateService.findByMetalAndPurity(ctxB, 'Gold', '22K', 'BDT');
    const rateGlobal = await metalRateService.findByMetalAndPurity(ctxGlobal, 'Gold', '22K', 'BDT');

    expect(rateA?.ratePerGram).toBe(13500);
    expect(rateB?.ratePerGram).toBe(12000);
    expect(rateGlobal?.ratePerGram).toBe(12000);

    // Cross-tenant findOne fails closed
    expect(await metalRateService.findOne(ctxB, String(updatedA.id))).toBeNull();
    expect((await metalRateService.findOne(ctxA, String(updatedA.id)))?.id).toBe(updatedA.id);

    // History is isolated strictly per channel
    const histA = await metalRateService.findHistory(ctxA, { currencyCode: 'BDT' });
    const histB = await metalRateService.findHistory(ctxB, { currencyCode: 'BDT' });
    expect(histA).toHaveLength(1);
    expect(histA[0].newRatePerGram).toBe(13500);
    expect(histB).toHaveLength(0);
  });

  it('isolates making charge, wastage, and VAT settings per channel without mutating __global__', async () => {
    const { settingsService } = createInMemoryMultiTenantHarness();
    const ctxA = { channelId: '10', channel: { code: 'shop-a' } } as any;
    const ctxB = { channelId: '20', channel: { code: 'shop-b' } } as any;
    const ctxGlobal = { channelId: '1', channel: { code: '__default_channel__' } } as any;

    await settingsService.updateSettings(ctxA, {
      currencyCode: 'BDT',
      makingChargeValue: 18,
      defaultWastagePercent: 2.5,
      vatPricingMode: 'exclusive',
    });

    const sA = await settingsService.getSettings(ctxA, 'BDT');
    const sB = await settingsService.getSettings(ctxB, 'BDT');
    const sG = await settingsService.getSettings(ctxGlobal, 'BDT');

    expect(sA.makingChargeValue).toBe(18);
    expect(sA.defaultWastagePercent).toBe(2.5);
    expect(sA.vatPricingMode).toBe('exclusive');
    expect(sB.makingChargeValue).toBe(12);
    expect(sB.vatPricingMode).toBe('inclusive');
    expect(sG.makingChargeValue).toBe(12);
  });
});
