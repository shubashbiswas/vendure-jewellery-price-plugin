# AGENTS.md

Instructions for AI coding agents working on `vendure-jewellery-price`.

## Project Overview

Standalone Vendure v3 plugin (`compatibility: '^3.0.0'`) implementing **South Asia-first & global** dynamic jewellery price management (`BD`, `IN`, `PK`, `NP`, `LK`, `GLOBAL`), inspired by [`shubashbiswas/Jewellery-Prices-Management`](https://github.com/shubashbiswas/Jewellery-Prices-Management).

## Layout

- `src/constants.ts` — Injection token, `WEIGHT_CONSTANTS` (Bhori/Ana/Rotti/Point, 10g, Tola, Poun/Sovereign 8g, Troy Oz, DWT, Carat), `MARKET_PRESETS` (`BD`, `IN`, `PK`, `NP`, `LK`, `GLOBAL`), and `manageJewelleryPricesPermission`.
- `src/types.ts` — Plugin options, enums (`MetalType`, `MakingChargeType`, `VatPricingMode`, `WeightUnit`), DTOs, and breakdown interfaces.
- `src/jewellery-price.plugin.ts` — `@VendurePlugin` class with static `init(options)`, custom permissions, `ProductVariant` / `OrderLine` custom fields (incl. `wastagePercent`, `hsnCode`, `Palladium`, and snapshot fields), `dashboard` extension pointer, and pricing strategies.
- `src/entities/` — TypeORM `VendureEntity` classes (`MetalRate` keyed uniquely by `(metalType, purity, currencyCode)`, `JewelleryPriceSettings` with regional labels, wastage, and split tax flags).
- `src/utils/pricing-math.ts` — Pure domain math (weight/rate conversions and flat or split-tax pricing breakdown). Keep DB/NestJS imports out of this file.
- `src/services/` — Business logic services (`MetalRateService`, `JewelleryPriceSettingsService`, `JewelleryPricingService`, `JewelleryCatalogSyncService`, `OrderSnapshotSubscriber`).
- `src/strategies/` — `OrderItemPriceCalculationStrategy` and `ProductVariantPriceCalculationStrategy`.
- `src/api/` — Shop & Admin GraphQL schema extensions (`gql`) and resolvers.
- `src/dashboard/` — Vendure v3 React Dashboard UI extension (`index.tsx`), copied into `dist/dashboard/` during build.
- `test/` — Vitest unit tests (`pricing-math.spec.ts`, `global-markets.spec.ts`, `catalog-sync.spec.ts`, `plugin-config.spec.ts`).

## Common Commands

```bash
npm run typecheck   # TypeScript check without emitting
npm run build       # Compile dist/ with declarations and copy dashboard/
npm test            # Run Vitest unit tests
```

## Vendure Plugin Conventions

1. **No `process.env` reads inside plugin code.** Read deployment values in the host app's `vendure-config.ts` and pass them via `JewelleryPricePlugin.init(options)`.
2. **Always forward `RequestContext` (`ctx`).** Pass `ctx` into every `this.connection.getRepository(ctx, Entity)` and service call so transactions and channel isolation work properly.
3. **Use `@Transaction()` on Admin API mutations** that mutate database state.
4. **JSON-serializable JobQueue payloads.** Serialize `RequestContext` via `ctx.serialize()` and rehydrate with `RequestContext.deserialize()` inside job processors.
5. **Non-jewellery fallback:** If a `ProductVariant` has no positive `customFields.netWeightGrams`, pricing strategies and services must return `null` / fall back to Vendure's standard price.
6. **Minor units at Vendure boundaries:** Store monetary `customFields` (`stoneValue`, `customMakingCharge`, `snapshot*`) and return `PriceCalculationResult.price` in minor currency units (`minorUnitFactor`, default `100`).
7. **Multi-currency rate lookups:** Always scope `MetalRate` queries by `(metalType, purity, currencyCode)` preferring `ctx.currencyCode`.
8. **Backwards compatibility:** Keep `marketPreset: 'BD'` as the default, with `defaultWastagePercent: 0` and `enableSplitTax: false` so existing BAJUS calculations remain unchanged.
