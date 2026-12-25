# vendure-jewellery-price

A **multi-region dynamic jewellery price management plugin** for **Vendure v3** (`^3.0.0`) — **South Asia-first** (Bangladesh, India, Pakistan, Nepal, Sri Lanka) and ready for **Global** markets. Inspired by [`shubashbiswas/Jewellery-Prices-Management`](https://github.com/shubashbiswas/Jewellery-Prices-Management).

> **Why a plugin?** Vendure core and its [built-in core plugins](https://docs.vendure.io/current/framework/reference/core-plugins) (`AdminUiPlugin`, `AssetServerPlugin`, `DashboardPlugin`, `EmailPlugin`, `GraphiQLPlugin`, `HardenPlugin`, `JobQueuePlugin`, `McpPlugin`, `TelemetryPlugin`) do not natively support live precious-metal rates, traditional South Asian weight units, wastage/making charges, split GST, or historical order-line rate snapshotting.

## Supported Market Presets

Configure `marketPreset` in `JewelleryPricePlugin.init({ marketPreset })` to seed regional defaults, currency symbols, quote units, purities, and tax rules:

| Preset | Market | Currency | Source Label | Default Quote Unit | Default Tax |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`BD`** *(default)* | Bangladesh | `BDT` (`৳`) | `BAJUS` | **Bhori** (`11.664 g`) | 5% NBR VAT (inclusive) |
| **`IN`** | India | `INR` (`₹`) | `IBJA / BIS` | **10 Grams** (`10 g`) | 3% GST (exclusive) + optional split 5% making tax |
| **`PK`** | Pakistan | `PKR` (`Rs`) | `APGJSA` | **Tola** (`11.6638 g`) | 18% GST (configurable, off by default) |
| **`NP`** | Nepal | `NPR` (`रू`) | `FENEGOSIDA` | **Tola** (`11.6638 g`) | 13% VAT (configurable, off by default) |
| **`LK`** | Sri Lanka | `LKR` (`Rs`) | `NGJA` | **Poun / Sovereign** (`8 g`) | 18% VAT (configurable, off by default) |
| **`GLOBAL`** | International | `USD` (`$`) | `Spot Market` | **Troy Ounce** (`31.1035 g`) | Off / exclusive (includes `Palladium`) |

## Key Features

- **Multi-Currency Live Metal Rates (`MetalRate` entity):**
  - Unique key scoped to `(metalType, purity, currencyCode)` so a single Vendure instance can serve multiple countries/currencies simultaneously.
  - Supports **Gold** (`24K`, `22K`, `21K`, `20K`, `18K`, `14K`, `10K`, `9K`, `Traditional`), **Silver** (`999`, `925`), **Platinum** (`950`), and **Palladium** (`950`).
  - Accepts rates in **Gram**, **10 Grams**, **Bhori**, or **Troy Ounce** with automatic round-trip conversion.
  - Tracks effective date and official circular/market reference note.
- **South Asian & Global Weight Conversions:**
  - `convertBanglaUnitsToGrams({ bhori, ana, rotti, point })` (BAJUS standard: `1 Bhori = 16 Ana = 96 Rotti = 960 Point = 11.664 g`, `0.01215 g/point`).
  - Exact BigInt scaled decimal arithmetic (`10^8` scale) in `src/utils/pricing-math.ts` with zero external runtime dependencies to prevent IEEE-754 rounding drift.
  - Multi-repo plugin parity helper: `scripts/sync-vendure-plugins.sh --check` / `--sync` (reads `scripts/vendure-repos.manifest` across `vendure-jewelry-shared-template`, `vendure-jewelry-dedicated-template`, `vendure-muktajewellers`, `vendure-fashion-shared-template`, and `vendure-fashion-dedicated-template`).
  - `convertWeightToGrams(value, unit)` supporting `gram`, `ten_gram`, `bhori`, `tola`, `poun` (`8 g`), `troy_oz` (`31.1035 g`), `dwt` (`1.5552 g`), and `carat` (`0.2 g`).
- **Dynamic Pricing Engine:**
  - Wired into `JewelleryOrderItemPriceStrategy` (`OrderItemPriceCalculationStrategy`) and `JewelleryVariantPriceStrategy` (`ProductVariantPriceCalculationStrategy`).
  - Non-jewellery variants (`netWeightGrams <= 0`) fall back automatically to standard Vendure prices.
  - Formula:
    $$\text{Metal Value} = \text{Net Weight (g)} \times \text{Live Rate/g}$$
    $$\text{Wastage (VA)} = \text{Metal Value} \times \frac{\text{Wastage \%}}{100}$$
    $$\text{Subtotal} = \text{Metal Value} + \text{Wastage} + \text{Making Charge} + \text{Stone Value}$$
    - **Flat tax (BD NBR VAT / Global):** $\text{Tax} = \text{Subtotal} \times \text{Tax Rate}$
    - **Split tax (India GST):** $(\text{Metal} + \text{Wastage} + \text{Stone}) \times \text{Metal Tax Rate} + \text{Making} \times \text{Making Tax Rate}$
- **Making Charges & Wastage (VA):**
  - Global modes: `percentage`, `fixed_per_gram`, `fixed_per_bhori`.
  - Per-variant `customMakingCharge` override, `wastagePercent` (VA %), and `hsnCode` (e.g. `7113` for India GST).
- **Historical Order Rate Protection:**
  - `OrderSnapshotSubscriber` listens to `OrderStateTransitionEvent` and permanently freezes `snapshotCurrencyCode`, `snapshotMetalType`, `snapshotPurity`, `snapshotNetWeightGrams`, `snapshotRatePerGram`, `snapshotRatePerBhori`, `snapshotMetalValue`, `snapshotWastageValue`, `snapshotMakingCharge`, `snapshotStoneValue`, `snapshotVatRate`, `snapshotVatAmount`, `snapshotTotalPrice`, and `snapshotEffectiveDate` onto `OrderLine.customFields`.
- **Background JobQueue Catalog Sync (`JewelleryCatalogSyncService`):**
  - Enqueues non-blocking bulk catalog price updates via `queueJewelleryCatalogSync(dryRun: Boolean): Job!` using JSON-serializable payloads (`SerializedRequestContext`).
  - Compatible with both `DefaultJobQueuePlugin` (SQL) and `BullMQJobQueuePlugin` (Redis).
- **Vendure v3 React Dashboard Extension (`src/dashboard/index.tsx`):**
  - Adds a **Metal Rates & Pricing** page (`/jewellery-prices`) under **Catalog** with dynamic labels/currency symbols, multi-currency filter pills, live two-way **Gram ⇄ (Bhori / Tola / 10g / Poun / Troy Oz)** table, Making Charge / Wastage % / Split GST settings, tabbed **Global/IN vs Bhori (BD)** weight converter, dry-run preview, and background sync trigger.
- **Admin & Shop GraphQL APIs:**
  - Admin mutations guarded by custom `ManageJewelleryPrices` permission and `@Transaction()`.
  - Public Shop queries for live rates, settings, variant price breakdowns, and weight conversions.

## Installation & Setup

```ts
// src/vendure-config.ts
import { VendureConfig } from '@vendure/core';
import { JewelleryPricePlugin } from 'vendure-jewellery-price';

export const config: VendureConfig = {
  // ...
  plugins: [
    JewelleryPricePlugin.init({
      marketPreset: 'BD', // 'BD' | 'IN' | 'PK' | 'NP' | 'LK' | 'GLOBAL'
      // Optional overrides:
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

> Generate and run a TypeORM migration after adding or upgrading the plugin so `jewellery_metal_rate`, `jewellery_price_settings`, and the `ProductVariant` / `OrderLine` custom field columns are created in your database.

## GraphQL Quick Reference

### Shop API (Public)
```graphql
query {
  metalRates(currencyCode: "INR", onlyActive: true) {
    id
    metalType
    purity
    displayName
    currencyCode
    ratePerGram
    ratePer10Grams
    ratePerBhori
    ratePerTroyOz
    effectiveDate
    circularNote
  }

  # Alias kept for BAJUS storefront compatibility
  bajusRates {
    purity
    ratePerGram
    ratePerBhori
  }

  jewelleryPriceBreakdown(productVariantId: "1") {
    currencyCode
    metalType
    purity
    netWeightGrams
    ratePerGram
    ratePer10Grams
    ratePerBhori
    ratePerTroyOz
    metalValue
    wastagePercent
    wastageValue
    makingCharge
    stoneValue
    subtotal
    vatRate
    metalTaxAmount
    makingChargeTaxRate
    makingChargeTaxAmount
    vatAmount
    totalPrice
    priceIncludesTax
  }

  convertBengaliWeightToGrams(input: { bhori: 1, ana: 4, rotti: 2, point: 10 })
  convertWeightToGrams(value: 1, unit: poun)
}
```

### Admin API (`ManageJewelleryPrices` permission)
```graphql
mutation {
  updateMetalRate(input: {
    metalType: Gold
    purity: "22K"
    currencyCode: "INR"
    ratePer10Grams: 73300
    effectiveDate: "2026-12-19"
    circularNote: "IBJA Daily Rate"
  }) {
    id
    currencyCode
    purity
    ratePerGram
    ratePer10Grams
  }

  updateJewelleryPriceSettings(input: {
    makingChargeType: percentage
    makingChargeValue: 10
    defaultWastagePercent: 8
    enableGovtVat: true
    govtVatRate: 3
    enableSplitTax: true
    makingChargeTaxRate: 5
    vatPricingMode: exclusive
    currencySymbol: "₹"
    rateSourceLabel: "IBJA / BIS"
    taxLabel: "GST"
    quoteUnit: "ten_gram"
  }) {
    id
    defaultWastagePercent
    enableSplitTax
    govtVatRate
    makingChargeTaxRate
    quoteUnit
  }

  syncJewelleryCatalogPrices(dryRun: true) {
    totalScanned
    totalUpdated
    skipped
  }

  queueJewelleryCatalogSync(dryRun: false) {
    id
    queueName
    state
  }
}
```

## Development

```bash
npm install
npm run typecheck   # Type-check without emitting
npm run build       # Compile dist/ and copy src/dashboard/ -> dist/dashboard/
npm test            # Run Vitest unit test suite
```

## License

MIT
