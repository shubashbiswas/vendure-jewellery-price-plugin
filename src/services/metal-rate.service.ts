import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import {
  Logger,
  RequestContext,
  RequestContextService,
  TransactionalConnection,
  UserInputError,
} from '@vendure/core';
import {
  getPresetConfig,
  JEWELLERY_PRICE_PLUGIN_OPTIONS,
} from '../constants';
import { MetalRate } from '../entities/metal-rate.entity';
import {
  JewelleryPricePluginOptions,
  MetalType,
  UpdateMetalRateInput,
} from '../types';
import {
  ratePer10GramsToGram,
  ratePerBhoriToGram,
  ratePerGramTo10Grams,
  ratePerGramToBhori,
  ratePerGramToTroyOz,
  ratePerTroyOzToGram,
} from '../utils/pricing-math';

const LOGGER_CTX = 'JewelleryPricePlugin';

@Injectable()
export class MetalRateService implements OnApplicationBootstrap {
  constructor(
    private connection: TransactionalConnection,
    private requestContextService: RequestContextService,
    @Inject(JEWELLERY_PRICE_PLUGIN_OPTIONS)
    private options: JewelleryPricePluginOptions,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.options.seedDefaults === false) {
      return;
    }

    try {
      const ctx = await this.requestContextService.create({ apiType: 'admin' });
      const repo = this.connection.getRepository(ctx, MetalRate);
      const existingCount = await repo.count();
      if (existingCount > 0) {
        return;
      }

      const preset = getPresetConfig(this.options.marketPreset);
      const currencyCode =
        this.options.defaultCurrencyCode ?? preset.currencyCode;
      const seeds = this.options.initialRates ?? preset.defaultRates;
      const today = new Date().toISOString().slice(0, 10);

      for (const seed of seeds) {
        await repo.save(
          repo.create({
            metalType: seed.metalType,
            purity: seed.purity,
            displayName: seed.displayName,
            purityLabel: seed.purityLabel,
            ratePerGram: seed.ratePerGram,
            currencyCode,
            effectiveDate: today,
            circularNote: preset.circularNote,
            isActive: true,
          }),
        );
      }

      Logger.info(
        `Seeded ${seeds.length} default metal rates for preset ${this.options.marketPreset ?? 'BD'} (${currencyCode}).`,
        LOGGER_CTX,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      Logger.warn(
        `Skipped default metal rate seeding (run migrations first if table does not exist): ${msg}`,
        LOGGER_CTX,
      );
    }
  }

  async findAll(
    ctx: RequestContext,
    onlyActive = false,
    currencyCode?: string,
  ): Promise<MetalRate[]> {
    const repo = this.connection.getRepository(ctx, MetalRate);
    const where: Record<string, unknown> = {};
    if (onlyActive) where.isActive = true;
    if (currencyCode) where.currencyCode = currencyCode.toUpperCase();

    return repo.find({
      where: Object.keys(where).length > 0 ? where : undefined,
      order: { currencyCode: 'ASC', metalType: 'ASC', ratePerGram: 'DESC' },
    });
  }

  async findOne(ctx: RequestContext, id: string): Promise<MetalRate | null> {
    const repo = this.connection.getRepository(ctx, MetalRate);
    return repo.findOne({ where: { id } });
  }

  async findByMetalAndPurity(
    ctx: RequestContext,
    metalType: MetalType,
    purity: string,
    currencyCode?: string,
  ): Promise<MetalRate | null> {
    const repo = this.connection.getRepository(ctx, MetalRate);
    const preset = getPresetConfig(this.options.marketPreset);
    const preferredCurrency = (
      currencyCode ||
      String(ctx.currencyCode || '') ||
      this.options.defaultCurrencyCode ||
      preset.currencyCode
    ).toUpperCase();

    // First look in the preferred currency (e.g. INR, USD, BDT)
    let rates = await repo.find({
      where: { metalType, currencyCode: preferredCurrency, isActive: true },
    });

    // If no rates exist for the channel currency, fall back to configured default currency
    if (rates.length === 0) {
      const fallbackCurrency = (
        this.options.defaultCurrencyCode ?? preset.currencyCode
      ).toUpperCase();
      if (fallbackCurrency !== preferredCurrency) {
        rates = await repo.find({
          where: { metalType, currencyCode: fallbackCurrency, isActive: true },
        });
      }
    }

    // Final fallback: any active rate for this metal
    if (rates.length === 0) {
      rates = await repo.find({
        where: { metalType, isActive: true },
      });
    }

    if (rates.length === 0) {
      return null;
    }

    const normalizedPurity = purity.toLowerCase().trim();
    const exact = rates.find(
      (r) => r.purity.toLowerCase().trim() === normalizedPurity,
    );
    if (exact) {
      return exact;
    }

    const partial = rates.find((r) => {
      const rp = r.purity.toLowerCase();
      if (normalizedPurity.includes('24k') && rp.includes('24k')) return true;
      if (normalizedPurity.includes('22k') && rp.includes('22k')) return true;
      if (normalizedPurity.includes('21k') && rp.includes('21k')) return true;
      if (normalizedPurity.includes('20k') && rp.includes('20k')) return true;
      if (normalizedPurity.includes('18k') && rp.includes('18k')) return true;
      if (normalizedPurity.includes('14k') && rp.includes('14k')) return true;
      if (normalizedPurity.includes('10k') && rp.includes('10k')) return true;
      if (normalizedPurity.includes('9k') && rp.includes('9k')) return true;
      if (normalizedPurity.includes('trad') && rp.includes('trad')) return true;
      return normalizedPurity.includes(rp) || rp.includes(normalizedPurity);
    });

    if (partial) {
      return partial;
    }

    if (metalType === 'Gold') {
      const gold22 = rates.find((r) => r.purity.toLowerCase().includes('22k'));
      if (gold22) return gold22;
    }

    return rates[0];
  }

  async upsert(
    ctx: RequestContext,
    input: UpdateMetalRateInput,
  ): Promise<MetalRate> {
    const ratePerGram = this.resolveRatePerGram(input);
    if (ratePerGram <= 0) {
      throw new UserInputError(
        'Provide a positive ratePerGram, ratePer10Grams, ratePerBhori, or ratePerTroyOz.',
      );
    }

    const preset = getPresetConfig(this.options.marketPreset);
    const currencyCode = (
      input.currencyCode ??
      this.options.defaultCurrencyCode ??
      preset.currencyCode
    ).toUpperCase();

    const repo = this.connection.getRepository(ctx, MetalRate);
    let entity = await repo.findOne({
      where: {
        metalType: input.metalType,
        purity: input.purity,
        currencyCode,
      },
    });

    if (!entity) {
      entity = repo.create({
        metalType: input.metalType,
        purity: input.purity,
        displayName:
          input.displayName ?? `${input.metalType} ${input.purity}`,
        purityLabel: input.purityLabel ?? input.purity,
        ratePerGram,
        currencyCode,
        effectiveDate:
          input.effectiveDate ?? new Date().toISOString().slice(0, 10),
        circularNote: input.circularNote ?? null,
        isActive: input.isActive ?? true,
      });
    } else {
      entity.ratePerGram = ratePerGram;
      if (input.displayName !== undefined) {
        entity.displayName = input.displayName;
      }
      if (input.purityLabel !== undefined) {
        entity.purityLabel = input.purityLabel;
      }
      if (input.effectiveDate !== undefined) {
        entity.effectiveDate = input.effectiveDate;
      }
      if (input.circularNote !== undefined) {
        entity.circularNote = input.circularNote;
      }
      if (input.isActive !== undefined) {
        entity.isActive = input.isActive;
      }
    }

    return repo.save(entity);
  }

  async bulkUpsert(
    ctx: RequestContext,
    inputs: UpdateMetalRateInput[],
  ): Promise<MetalRate[]> {
    const results: MetalRate[] = [];
    for (const input of inputs) {
      results.push(await this.upsert(ctx, input));
    }
    return results;
  }

  getRatePerBhori(rate: MetalRate): number {
    return ratePerGramToBhori(Number(rate.ratePerGram));
  }

  getRatePer10Grams(rate: MetalRate): number {
    return ratePerGramTo10Grams(Number(rate.ratePerGram));
  }

  getRatePerTroyOz(rate: MetalRate): number {
    return ratePerGramToTroyOz(Number(rate.ratePerGram));
  }

  private resolveRatePerGram(input: UpdateMetalRateInput): number {
    if (input.ratePerGram !== undefined && input.ratePerGram !== null) {
      return Number(input.ratePerGram);
    }
    if (input.ratePer10Grams !== undefined && input.ratePer10Grams !== null) {
      return ratePer10GramsToGram(Number(input.ratePer10Grams));
    }
    if (input.ratePerBhori !== undefined && input.ratePerBhori !== null) {
      return ratePerBhoriToGram(Number(input.ratePerBhori));
    }
    if (input.ratePerTroyOz !== undefined && input.ratePerTroyOz !== null) {
      return ratePerTroyOzToGram(Number(input.ratePerTroyOz));
    }
    return 0;
  }
}
