import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import {
  Logger,
  RequestContext,
  RequestContextService,
  TransactionalConnection,
  UserInputError,
} from '@vendure/core';
import {
  buildSettingsKey,
  getPresetConfig,
  GLOBAL_CHANNEL_SCOPE,
  JEWELLERY_PRICE_PLUGIN_OPTIONS,
  resolveChannelScope,
} from '../constants';
import { JewelleryPriceSettings } from '../entities/jewellery-price-settings.entity';
import { MetalRateHistory } from '../entities/metal-rate-history.entity';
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
      const today = new Date().toISOString().slice(0, 10);

      const presetsToSeed =
        this.options.seedMarketPresets && this.options.seedMarketPresets.length > 0
          ? this.options.seedMarketPresets
          : [this.options.marketPreset ?? 'BD'];

      let totalSeeded = 0;

      const allowed = this.getAllowedCurrencies();

      for (const presetKey of presetsToSeed) {
        const preset = getPresetConfig(presetKey);
        const currencyCode = (
          presetsToSeed.length === 1 && this.options.defaultCurrencyCode
            ? this.options.defaultCurrencyCode
            : preset.currencyCode
        ).toUpperCase();
        if (allowed && !allowed.has(currencyCode)) {
          continue;
        }
        const seeds =
          presetsToSeed.length === 1 && this.options.initialRates
            ? this.options.initialRates
            : preset.defaultRates;

        for (const seed of seeds) {
          const exists = await repo.findOne({
            where: {
              channelScope: GLOBAL_CHANNEL_SCOPE,
              metalType: seed.metalType,
              purity: seed.purity,
              currencyCode,
            },
          });
          if (exists) {
            continue;
          }

          await repo.save(
            repo.create({
              channelScope: GLOBAL_CHANNEL_SCOPE,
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
          totalSeeded++;
        }
      }

      if (totalSeeded > 0) {
        Logger.info(
          `Seeded ${totalSeeded} default metal rate(s) across presets: ${presetsToSeed.join(', ')}.`,
          LOGGER_CTX,
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      Logger.warn(
        `Skipped default metal rate seeding (run migrations first if table does not exist): ${msg}`,
        LOGGER_CTX,
      );
    }
  }

  private getScope(ctx: RequestContext): string {
    return resolveChannelScope(ctx, Boolean(this.options.multiTenantMode));
  }

  /**
   * Copies platform `'__global__'` rates (optionally filtered to a single currency)
   * into the active channel's own editable scope so new tenants start live and
   * can customize rates independently without affecting any other channel.
   */
  async seedChannelDefaults(
    ctx: RequestContext,
    currencyCode?: string,
  ): Promise<number> {
    const channelScope = this.getScope(ctx);
    if (channelScope === GLOBAL_CHANNEL_SCOPE) {
      return 0;
    }
    const repo = this.connection.getRepository(ctx, MetalRate);
    const sourceWhere: Record<string, unknown> = {
      channelScope: GLOBAL_CHANNEL_SCOPE,
    };
    if (currencyCode) {
      sourceWhere.currencyCode = currencyCode.toUpperCase();
    }
    const globals = await repo.find({ where: sourceWhere });
    let created = 0;
    for (const g of globals) {
      const exists = await repo.findOne({
        where: {
          channelScope,
          metalType: g.metalType,
          purity: g.purity,
          currencyCode: g.currencyCode,
        },
      });
      if (exists) continue;
      await repo.save(
        repo.create({
          channelScope,
          metalType: g.metalType,
          purity: g.purity,
          displayName: g.displayName,
          purityLabel: g.purityLabel,
          ratePerGram: Number(g.ratePerGram),
          currencyCode: g.currencyCode,
          effectiveDate: g.effectiveDate ?? new Date().toISOString().slice(0, 10),
          circularNote: g.circularNote ?? null,
          isActive: g.isActive,
        }),
      );
      created++;
    }
    return created;
  }

  async findAll(
    ctx: RequestContext,
    onlyActive = false,
    currencyCode?: string,
  ): Promise<MetalRate[]> {
    const repo = this.connection.getRepository(ctx, MetalRate);
    const channelScope = this.getScope(ctx);
    const baseWhere: Record<string, unknown> = {};
    if (onlyActive) baseWhere.isActive = true;
    if (currencyCode) baseWhere.currencyCode = currencyCode.toUpperCase();

    const scopedRows = await repo.find({
      where: { ...baseWhere, channelScope },
      order: { currencyCode: 'ASC', metalType: 'ASC', ratePerGram: 'DESC' },
    });

    // If a newly created tenant channel has zero rows of its own (even inactive ones),
    // fall back read-only to platform global defaults until seeded or edited.
    if (scopedRows.length === 0 && channelScope !== GLOBAL_CHANNEL_SCOPE) {
      const ownCountWhere: Record<string, unknown> = { channelScope };
      if (currencyCode) ownCountWhere.currencyCode = currencyCode.toUpperCase();
      const anyOwnRows = await repo.find({ where: ownCountWhere });
      if (anyOwnRows.length === 0) {
        return repo.find({
          where: { ...baseWhere, channelScope: GLOBAL_CHANNEL_SCOPE },
          order: { currencyCode: 'ASC', metalType: 'ASC', ratePerGram: 'DESC' },
        });
      }
    }

    return scopedRows;
  }

  async findOne(ctx: RequestContext, id: string): Promise<MetalRate | null> {
    const repo = this.connection.getRepository(ctx, MetalRate);
    const channelScope = this.getScope(ctx);
    const row = await repo.findOne({ where: { id, channelScope } });
    if (row || channelScope === GLOBAL_CHANNEL_SCOPE) {
      return row;
    }
    return null;
  }

  async findByMetalAndPurity(
    ctx: RequestContext,
    metalType: MetalType,
    purity: string,
    currencyCode?: string,
  ): Promise<MetalRate | null> {
    const repo = this.connection.getRepository(ctx, MetalRate);
    const channelScope = this.getScope(ctx);
    const preset = getPresetConfig(this.options.marketPreset);
    const preferredCurrency = (
      currencyCode ||
      String(ctx.currencyCode || '') ||
      this.options.defaultCurrencyCode ||
      preset.currencyCode
    ).toUpperCase();

    const candidateScopes =
      channelScope === GLOBAL_CHANNEL_SCOPE
        ? [GLOBAL_CHANNEL_SCOPE]
        : [channelScope, GLOBAL_CHANNEL_SCOPE];

    let rates: MetalRate[] = [];
    for (const scope of candidateScopes) {
      rates = await repo.find({
        where: {
          channelScope: scope,
          metalType,
          currencyCode: preferredCurrency,
          isActive: true,
        },
      });
      if (rates.length > 0) break;

      const fallbackCurrency = (
        this.options.defaultCurrencyCode ?? preset.currencyCode
      ).toUpperCase();
      if (fallbackCurrency !== preferredCurrency) {
        rates = await repo.find({
          where: {
            channelScope: scope,
            metalType,
            currencyCode: fallbackCurrency,
            isActive: true,
          },
        });
        if (rates.length > 0) break;
      }

      rates = await repo.find({
        where: { channelScope: scope, metalType, isActive: true },
      });
      if (rates.length > 0) break;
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

    const channelScope = this.getScope(ctx);
    const repo = this.connection.getRepository(ctx, MetalRate);
    const historyRepo = this.connection.getRepository(ctx, MetalRateHistory);
    let entity = await repo.findOne({
      where: {
        channelScope,
        metalType: input.metalType,
        purity: input.purity,
        currencyCode,
      },
    });

    const isNew = !entity;
    const previousRatePerGram = entity ? Number(entity.ratePerGram) : null;

    if (!entity) {
      entity = repo.create({
        channelScope,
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

    const saved = await repo.save(entity);

    // Record history strictly when:
    // 1. Rate history service is enabled (DB setting takes precedence over plugin option)
    // 2. Currency is within allowedCurrencies (if configured for single-region stores)
    // 3. The actual ratePerGram value changed (ignore metadata-only or no-op saves)
    let enableHistory = this.options.enableRateHistory !== false;
    let allowed = this.getAllowedCurrencies();

    try {
      const settingsRepo = this.connection.getRepository(
        ctx,
        JewelleryPriceSettings,
      );
      const scopedSettings = await settingsRepo?.findOne?.({
        where: { key: buildSettingsKey(channelScope, null) },
      });
      const settings =
        scopedSettings ??
        (channelScope !== GLOBAL_CHANNEL_SCOPE
          ? await settingsRepo?.findOne?.({
              where: { key: buildSettingsKey(GLOBAL_CHANNEL_SCOPE, null) },
            })
          : null);
      if (settings) {
        enableHistory = Boolean(settings.enableRateHistory);
        if (settings.allowedCurrencies !== undefined && settings.allowedCurrencies !== null) {
          const parsed = settings.allowedCurrencies
            .split(',')
            .map((c) => c.trim().toUpperCase())
            .filter(Boolean);
          allowed = parsed.length > 0 ? new Set(parsed) : null;
        }
      }
    } catch {
      // Fall back to plugin init options when settings table is unavailable.
    }

    const isCurrencyAllowed =
      !allowed || allowed.has(saved.currencyCode.toUpperCase());
    const rateChanged =
      isNew ||
      previousRatePerGram === null ||
      Math.abs(ratePerGram - previousRatePerGram) > 0.00001;

    if (enableHistory && isCurrencyAllowed && rateChanged) {
      const deltaPerGram =
        previousRatePerGram === null
          ? 0
          : Math.round((ratePerGram - previousRatePerGram) * 10000) / 10000;
      const changePercent =
        previousRatePerGram !== null && previousRatePerGram > 0
          ? Math.round((deltaPerGram / previousRatePerGram) * 10000) / 100
          : null;

      await historyRepo.save(
        historyRepo.create({
          channelScope,
          metalRateId: String(saved.id),
          metalType: saved.metalType,
          purity: saved.purity,
          currencyCode: saved.currencyCode,
          previousRatePerGram,
          newRatePerGram: ratePerGram,
          deltaPerGram,
          changePercent,
          effectiveDate: saved.effectiveDate ?? null,
          circularNote: saved.circularNote ?? null,
          changedByUserId: ctx.activeUserId ? String(ctx.activeUserId) : null,
        }),
      );
    }

    return saved;
  }

  private getAllowedCurrencies(): Set<string> | null {
    const list = this.options.allowedCurrencies;
    if (!list || list.length === 0) {
      return null;
    }
    return new Set(list.map((c) => c.trim().toUpperCase()).filter(Boolean));
  }

  async findHistory(
    ctx: RequestContext,
    options?: {
      currencyCode?: string;
      metalType?: MetalType;
      purity?: string;
      take?: number;
    },
  ): Promise<MetalRateHistory[]> {
    const repo = this.connection.getRepository(ctx, MetalRateHistory);
    const where: Record<string, unknown> = {
      channelScope: this.getScope(ctx),
    };
    if (options?.currencyCode) {
      where.currencyCode = options.currencyCode.toUpperCase();
    }
    if (options?.metalType) {
      where.metalType = options.metalType;
    }
    if (options?.purity) {
      where.purity = options.purity;
    }

    const take = Math.min(Math.max(Number(options?.take ?? 100), 1), 500);
    return repo.find({
      where: Object.keys(where).length > 0 ? where : undefined,
      order: { createdAt: 'DESC', id: 'DESC' },
      take,
    });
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
