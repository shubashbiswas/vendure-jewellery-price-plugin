import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

const commonTypes = gql`
  enum JewelleryMetalType {
    Gold
    Silver
    Platinum
    Palladium
  }

  enum MakingChargeType {
    percentage
    fixed_per_gram
    fixed_per_bhori
  }

  enum VatPricingMode {
    inclusive
    exclusive
  }

  enum WeightUnit {
    gram
    ten_gram
    bhori
    tola
    poun
    troy_oz
    dwt
    carat
  }

  type MetalRate implements Node {
    id: ID!
    createdAt: DateTime!
    updatedAt: DateTime!
    metalType: JewelleryMetalType!
    purity: String!
    displayName: String!
    purityLabel: String!
    ratePerGram: Float!
    ratePer10Grams: Float!
    ratePerBhori: Float!
    ratePerTroyOz: Float!
    currencyCode: String!
    effectiveDate: String
    circularNote: String
    isActive: Boolean!
  }

  type JewelleryPriceSettings implements Node {
    id: ID!
    createdAt: DateTime!
    updatedAt: DateTime!
    currencyCode: String
    makingChargeType: MakingChargeType!
    makingChargeValue: Float!
    defaultWastagePercent: Float!
    enableGovtVat: Boolean!
    govtVatRate: Float!
    enableSplitTax: Boolean!
    makingChargeTaxRate: Float!
    vatPricingMode: VatPricingMode!
    effectiveDate: String
    circularNote: String
    currencySymbol: String!
    rateSourceLabel: String!
    taxLabel: String!
    quoteUnit: String!
    enableRateHistory: Boolean!
    allowedCurrencies: String
  }

  type JewelleryPriceBreakdown {
    productVariantId: ID
    currencyCode: String!
    metalType: JewelleryMetalType!
    purity: String!
    netWeightGrams: Float!
    ratePerGram: Float!
    ratePer10Grams: Float!
    ratePerBhori: Float!
    ratePerTroyOz: Float!
    metalValue: Float!
    wastagePercent: Float!
    wastageValue: Float!
    makingCharge: Float!
    stoneValue: Float!
    subtotal: Float!
    vatRate: Float!
    metalTaxAmount: Float!
    makingChargeTaxRate: Float!
    makingChargeTaxAmount: Float!
    vatAmount: Float!
    vatMode: VatPricingMode!
    totalPrice: Float!
    totalPriceMinorUnits: Int!
    priceIncludesTax: Boolean!
    effectiveDate: String
    circularNote: String
    hallmarkCert: String
    certifyingBody: String
    certificateUrl: String
    buybackEligible: Boolean
    buybackDeductionPercent: Float
    estimatedBuybackValue: Float
  }

  input BengaliWeightInput {
    bhori: Float
    ana: Float
    rotti: Float
    point: Float
  }
`;

export const shopApiExtensions: DocumentNode = gql`
  ${commonTypes}

  extend type Query {
    bajusRates(currencyCode: String): [MetalRate!]!
    metalRates(currencyCode: String, onlyActive: Boolean): [MetalRate!]!
    jewelleryPriceSettings(currencyCode: String): JewelleryPriceSettings!
    jewelleryPriceBreakdown(productVariantId: ID!): JewelleryPriceBreakdown
    convertBengaliWeightToGrams(input: BengaliWeightInput!): Float!
    convertWeightToGrams(value: Float!, unit: WeightUnit!): Float!
  }
`;

export const adminApiExtensions: DocumentNode = gql`
  ${commonTypes}

  input UpdateMetalRateInput {
    metalType: JewelleryMetalType!
    purity: String!
    displayName: String
    purityLabel: String
    ratePerGram: Float
    ratePer10Grams: Float
    ratePerBhori: Float
    ratePerTroyOz: Float
    currencyCode: String
    effectiveDate: String
    circularNote: String
    isActive: Boolean
  }

  input UpdateJewelleryPriceSettingsInput {
    currencyCode: String
    makingChargeType: MakingChargeType
    makingChargeValue: Float
    defaultWastagePercent: Float
    enableGovtVat: Boolean
    govtVatRate: Float
    enableSplitTax: Boolean
    makingChargeTaxRate: Float
    vatPricingMode: VatPricingMode
    effectiveDate: String
    circularNote: String
    currencySymbol: String
    rateSourceLabel: String
    taxLabel: String
    quoteUnit: String
    enableRateHistory: Boolean
    allowedCurrencies: String
  }

  type SyncCatalogPricesResult {
    dryRun: Boolean!
    totalScanned: Int!
    totalUpdated: Int!
    skipped: Int!
    updatedVariantIds: [ID!]!
  }

  type MetalRateHistory implements Node {
    id: ID!
    createdAt: DateTime!
    updatedAt: DateTime!
    metalRateId: ID
    metalType: JewelleryMetalType!
    purity: String!
    currencyCode: String!
    previousRatePerGram: Float
    newRatePerGram: Float!
    deltaPerGram: Float!
    changePercent: Float
    effectiveDate: String
    circularNote: String
    changedByUserId: ID
  }

  extend type Query {
    metalRates(onlyActive: Boolean, currencyCode: String): [MetalRate!]!
    metalRate(id: ID!): MetalRate
    metalRateHistory(
      currencyCode: String
      metalType: JewelleryMetalType
      purity: String
      take: Int
    ): [MetalRateHistory!]!
    jewelleryPriceSettings(currencyCode: String): JewelleryPriceSettings!
    allJewelleryPriceSettings: [JewelleryPriceSettings!]!
    jewelleryPriceBreakdown(productVariantId: ID!): JewelleryPriceBreakdown
    jewelleryFacetValueCode: String
    convertBengaliWeightToGrams(input: BengaliWeightInput!): Float!
    convertWeightToGrams(value: Float!, unit: WeightUnit!): Float!
  }

  input UpdateJewelleryVariantSpecsInput {
    productVariantId: ID!
    isJewellery: Boolean!
    metalType: JewelleryMetalType
    goldPurity: String
    netWeightGrams: Float
    grossWeight: String
    stoneWeight: String
    stoneValue: Int
    stoneValueByCurrency: String
    customMakingCharge: Int
    customMakingChargeByCurrency: String
    wastagePercent: Float
    hallmarkCert: String
    certifyingBody: String
    certificateUrl: String
    buybackEligible: Boolean
    buybackDeductionPercent: Float
    hsnCode: String
  }

  extend type Mutation {
    updateMetalRate(input: UpdateMetalRateInput!): MetalRate!
    bulkUpdateMetalRates(input: [UpdateMetalRateInput!]!): [MetalRate!]!
    updateJewelleryPriceSettings(
      input: UpdateJewelleryPriceSettingsInput!
    ): JewelleryPriceSettings!
    updateJewelleryVariantSpecs(
      input: UpdateJewelleryVariantSpecsInput!
    ): JewelleryPriceBreakdown
    syncJewelleryCatalogPrices(dryRun: Boolean): SyncCatalogPricesResult!
    queueJewelleryCatalogSync(dryRun: Boolean): Job!
  }
`;
