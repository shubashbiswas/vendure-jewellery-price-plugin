# AGENTS.md

Instructions for AI coding agents working on `vendure-jewellery-price`.

## Project Overview

Standalone Vendure v3 plugin (`compatibility: '^3.0.0'`) implementing BAJUS-compliant dynamic jewellery price management inspired by [`shubashbiswas/Jewellery-Prices-Management`](https://github.com/shubashbiswas/Jewellery-Prices-Management).

## Layout

- `src/jewellery-price.plugin.ts` — `@VendurePlugin` class with static `init(options)`, custom permissions, `ProductVariant` / `OrderLine` custom fields, and pricing strategies.
- `src/entities/` — TypeORM `VendureEntity` classes (`MetalRate`, `JewelleryPriceSettings`).
- `src/utils/pricing-math.ts` — Pure domain math (Bhori-Ana-Rotti-Point conversions, BAJUS breakdown formula). Keep DB/NestJS imports out of this file.
- `src/services/` — Business logic services (`MetalRateService`, `JewelleryPriceSettingsService`, `JewelleryPricingService`, `JewelleryCatalogSyncService`, `OrderSnapshotSubscriber`).
- `src/dashboard/` — Vendure v3 React Dashboard UI extension (`index.tsx`), copied into `dist/dashboard/` during build.
- `src/strategies/` — `OrderItemPriceCalculationStrategy` and `ProductVariantPriceCalculationStrategy`.
- `src/api/` — Shop & Admin GraphQL schema extensions (`gql`) and resolvers.
- `test/` — Vitest unit tests.

## Common Commands

```bash
npm run typecheck   # TypeScript check without emitting
npm run build       # Compile dist/ with declarations
npm test            # Run Vitest unit tests
```

## Vendure Plugin Conventions

1. **No `process.env` reads inside plugin code.** Read deployment values in the host app's `vendure-config.ts` and pass them via `JewelleryPricePlugin.init(options)`.
2. **Always forward `RequestContext` (`ctx`).** Pass `ctx` into every `this.connection.getRepository(ctx, Entity)` and service call so transactions and channel isolation work properly.
3. **Use `@Transaction()` on Admin API mutations** that mutate database state.
4. **Non-jewellery fallback:** If a `ProductVariant` has no positive `customFields.netWeightGrams`, pricing strategies and services must return `null` / fall back to Vendure's standard price.
5. **Minor units at Vendure boundaries:** Store monetary `customFields` (`stoneValue`, `customMakingCharge`, `snapshot*`) and return `PriceCalculationResult.price` in minor currency units (`minorUnitFactor`, default `100`).
