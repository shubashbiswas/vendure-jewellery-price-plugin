# vendure-jewellery-price

A **BAJUS-compliant dynamic jewellery price management plugin** for **Vendure v3** (`^3.0.0`), ported from the Bangladesh Jewellery Commerce model in [`shubashbiswas/Jewellery-Prices-Management`](https://github.com/shubashbiswas/Jewellery-Prices-Management).

> **Why a plugin?** Vendure core and its [built-in core plugins](https://docs.vendure.io/current/framework/reference/core-plugins) (`AdminUiPlugin`, `AssetServerPlugin`, `DashboardPlugin`, `EmailPlugin`, `GraphiQLPlugin`, `HardenPlugin`, `JobQueuePlugin`, `McpPlugin`, `TelemetryPlugin`) do not natively support live precious-metal rates, traditional Bengali weight units, making charges, or historical order-line rate snapshotting.

## Features

- **BAJUS Live Metal Rates (`MetalRate` entity):**
  - Default seeds for `22K`, `21K`, `18K`, `Traditional` Gold, `Silver 925`, and `Platinum 950`.
  - Two-way conversion helpers: enter either `ratePerGram` or `ratePerBhori` ($1\text{ Bhori} = 11.664\text{ g}$).
  - Effective date & official BAJUS circular note tracking.
- **Traditional Bengali Weight System:**
  - `convertBanglaUnitsToGrams({ bhori, ana, rotti, point })` (also exposed as a GraphQL query).
- **Dynamic Pricing Engine:**
  - Registered via `JewelleryOrderItemPriceStrategy` (`OrderItemPriceCalculationStrategy`) and `JewelleryVariantPriceStrategy` (`ProductVariantPriceCalculationStrategy`).
  - Automatically falls back to standard Vendure prices for non-jewellery variants (`netWeightGrams <= 0`).
  - Formula:
    $$\text{Total} = (\text{Net Weight (g)} \times \text{Live Rate/g}) + \text{Making Charge} + \text{Stone Value} + \text{Govt. VAT}$$
- **Flexible Making Charges (কারিগর মজুরি):**
  - Global modes: `percentage`, `fixed_per_gram`, `fixed_per_bhori`.
  - Per-variant `customMakingCharge` override.
- **NBR 5% Govt. VAT Support:**
  - Configurable VAT rate & `inclusive` / `exclusive` display modes.
- **Historical Order Rate Protection:**
  - `OrderSnapshotSubscriber` listens to `OrderStateTransitionEvent` and permanently freezes rate, purity, net weight, making charge, stone value, and VAT onto `OrderLine.customFields`.
- **Background JobQueue Catalog Sync (`JewelleryCatalogSyncService`):**
  - Enqueue non-blocking bulk catalog price updates with `queueJewelleryCatalogSync(dryRun: Boolean): Job!` (works with `DefaultJobQueuePlugin` or `BullMQJobQueuePlugin`).
- **Vendure v3 React Dashboard Extension (`src/dashboard/index.tsx`):**
  - Adds a **BAJUS Metal Rates** page under **Catalog** with a live two-way Bhori ↔ Gram table, making charge & NBR 5% VAT form, Bhori-Ana-Rotti-Point calculator, and dry-run / background catalog sync buttons.
- **Admin & Shop GraphQL APIs:**
  - Protected Admin API mutations guarded by custom `ManageJewelleryPrices` permission and `@Transaction()`.
  - Public Shop API queries for storefront live rate tables, price breakdowns, and weight calculator.
- **Background JobQueue Catalog Sync (`JewelleryCatalogSyncService`):**
  - Enqueues `jewellery-catalog-sync` jobs via Vendure's `JobQueueService` (`queueJewelleryCatalogSync` mutation) so large catalog repricings run asynchronously in the worker process (compatible with both `DefaultJobQueuePlugin` and `BullMQJobQueuePlugin`).
- **Admin Dashboard UI Extension (`src/dashboard/index.tsx`):**
  - Built with `defineDashboardExtension` for Vendure v3's React Dashboard under **Catalog → BAJUS Metal Rates**.
  - Includes a live two-way **Bhori ↔ Gram** rate editor, circular memo tracking, Making Charge & NBR 5% VAT settings, **Bhori – Ana – Rotti – Point** weight calculator, and Dry Run / Background Sync controls.

## Installation & Setup

```ts
// src/vendure-config.ts
import { VendureConfig } from '@vendure/core';
import { JewelleryPricePlugin } from 'vendure-jewellery-price';

export const config: VendureConfig = {
  // ...
  plugins: [
    JewelleryPricePlugin.init({
      defaultCurrencyCode: 'BDT',
      seedDefaults: true,
      enableOrderSnapshotting: true,
      snapshotOnOrderStates: [
        'ArrangingPayment',
        'PaymentAuthorized',
        'PaymentSettled',
      ],
      minorUnitFactor: 100,
    }),
  ],
};
```

> Generate and run a TypeORM migration after adding the plugin so `jewellery_metal_rate`, `jewellery_price_settings`, and the new `ProductVariant` / `OrderLine` custom field columns are created in your database.

## GraphQL Quick Reference

### Shop API (Public)
```graphql
query {
  bajusRates {
    id
    metalType
    purity
    displayName
    ratePerGram
    ratePerBhori
    currencyCode
    effectiveDate
    circularNote
  }
  jewelleryPriceBreakdown(productVariantId: "1") {
    metalType
    purity
    netWeightGrams
    ratePerGram
    ratePerBhori
    metalValue
    makingCharge
    stoneValue
    subtotal
    vatRate
    vatAmount
    totalPrice
    priceIncludesTax
  }
  convertBengaliWeightToGrams(input: { bhori: 1, ana: 4, rotti: 2, point: 10 })
}
```

### Admin API (`ManageJewelleryPrices` permission)
```graphql
mutation {
  updateMetalRate(input: {
    metalType: Gold
    purity: "22K"
    ratePerBhori: 237362
    effectiveDate: "2026-12-19"
    circularNote: "BAJUS Circular 2026/12"
  }) {
    id
    purity
    ratePerGram
    ratePerBhori
  }

  updateJewelleryPriceSettings(input: {
    makingChargeType: percentage
    makingChargeValue: 12
    enableGovtVat: true
    govtVatRate: 5
    vatPricingMode: inclusive
  }) {
    id
    makingChargeType
    makingChargeValue
    govtVatRate
    vatPricingMode
  }

  syncJewelleryCatalogPrices(dryRun: false) {
    totalScanned
    totalUpdated
    skipped
    updatedVariantIds
  }
}
```

## Development

```bash
npm install
npm run typecheck
npm run build
npm test
```

## License

MIT
