import {
  LanguageCode,
  PluginCommonModule,
  RuntimeVendureConfig,
  VendurePlugin,
} from '@vendure/core';
import {
  adminApiExtensions,
  shopApiExtensions,
} from './api/api-extensions';
import {
  JewelleryPriceAdminResolver,
  MetalRateFieldResolver,
} from './api/jewellery-price-admin.resolver';
import { JewelleryPriceShopResolver } from './api/jewellery-price-shop.resolver';
import {
  JEWELLERY_PRICE_PLUGIN_OPTIONS,
  manageJewelleryPricesPermission,
} from './constants';
import { JewelleryPriceSettings } from './entities/jewellery-price-settings.entity';
import { MetalRateHistory } from './entities/metal-rate-history.entity';
import { MetalRate } from './entities/metal-rate.entity';
import { JewelleryCatalogSyncService } from './services/jewellery-catalog-sync.service';
import { JewelleryPriceSettingsService } from './services/jewellery-price-settings.service';
import { JewelleryPricingService } from './services/jewellery-pricing.service';
import { MetalRateService } from './services/metal-rate.service';
import { OrderSnapshotSubscriber } from './services/order-snapshot.subscriber';
import { JewelleryOrderItemPriceStrategy } from './strategies/jewellery-order-item-price.strategy';
import { JewelleryVariantPriceStrategy } from './strategies/jewellery-variant-price.strategy';
import { JewelleryPricePluginOptions } from './types';

/**
 * BAJUS-compliant dynamic jewellery price management plugin for Vendure v3.
 *
 * Features:
 * - Live BAJUS rates (22K, 21K, 18K, Traditional Gold, Silver 925, Platinum 950)
 * - Traditional Bengali weight system (Bhori, Ana, Rotti, Point -> Grams)
 * - Global & per-variant artisanal making charges (percentage, fixed/gram, fixed/bhori, override)
 * - NBR 5% Govt. VAT (inclusive or exclusive display modes)
 * - Dynamic price calculation via Vendure pricing strategies
 * - Historical OrderLine rate snapshotting via EventBus
 * - Full Shop & Admin GraphQL API extensions + custom permission
 */
@VendurePlugin({
  imports: [PluginCommonModule],
  entities: [MetalRate, MetalRateHistory, JewelleryPriceSettings],
  providers: [
    {
      provide: JEWELLERY_PRICE_PLUGIN_OPTIONS,
      useFactory: () => JewelleryPricePlugin.options,
    },
    MetalRateService,
    JewelleryPriceSettingsService,
    JewelleryPricingService,
    JewelleryCatalogSyncService,
    OrderSnapshotSubscriber,
  ],
  exports: [
    MetalRateService,
    JewelleryPriceSettingsService,
    JewelleryPricingService,
    JewelleryCatalogSyncService,
  ],
  dashboard: './dashboard/index.tsx',
  adminApiExtensions: {
    schema: adminApiExtensions,
    resolvers: [JewelleryPriceAdminResolver, MetalRateFieldResolver],
  },
  shopApiExtensions: {
    schema: shopApiExtensions,
    resolvers: [JewelleryPriceShopResolver, MetalRateFieldResolver],
  },
  configuration: (config: RuntimeVendureConfig) => {
    // 1. Register custom Admin API permission
    config.authOptions.customPermissions = [
      ...(config.authOptions.customPermissions ?? []),
      manageJewelleryPricesPermission,
    ];

    // 2. Extend ProductVariant custom fields for jewellery specs (isolated in their own "Jewellery" tab)
    config.customFields.ProductVariant = [
      ...(config.customFields.ProductVariant ?? []),
      {
        name: 'isJewellery',
        type: 'boolean',
        defaultValue: false,
        public: true,
        ui: { tab: 'Jewellery' },
        label: [{ languageCode: LanguageCode.en, value: 'Is Jewellery Item' }],
        description: [
          {
            languageCode: LanguageCode.en,
            value:
              'Enable dynamic precious-metal pricing for this variant. Keep OFF for apparel or standard fixed-price products.',
          },
        ],
      },
      {
        name: 'metalType',
        type: 'string',
        nullable: true,
        ui: { tab: 'Jewellery' },
        options: [
          {
            value: 'Gold',
            label: [{ languageCode: LanguageCode.en, value: 'Gold (স্বর্ণ)' }],
          },
          {
            value: 'Silver',
            label: [{ languageCode: LanguageCode.en, value: 'Silver (রূপা)' }],
          },
          {
            value: 'Platinum',
            label: [
              { languageCode: LanguageCode.en, value: 'Platinum (প্লাটিনাম)' },
            ],
          },
          {
            value: 'Palladium',
            label: [{ languageCode: LanguageCode.en, value: 'Palladium' }],
          },
        ],
        label: [{ languageCode: LanguageCode.en, value: 'Metal Type' }],
        description: [
          {
            languageCode: LanguageCode.en,
            value: 'Precious metal classification used for BAJUS rate lookup.',
          },
        ],
      },
      {
        name: 'goldPurity',
        type: 'string',
        nullable: true,
        ui: { tab: 'Jewellery' },
        options: [
          {
            value: '24K',
            label: [
              { languageCode: LanguageCode.en, value: '24K (99.9% Fine Gold)' },
            ],
          },
          {
            value: '22K',
            label: [
              {
                languageCode: LanguageCode.en,
                value: '22K (91.6% Hallmark Gold)',
              },
            ],
          },
          {
            value: '21K',
            label: [{ languageCode: LanguageCode.en, value: '21K (87.5% Gold)' }],
          },
          {
            value: '20K',
            label: [{ languageCode: LanguageCode.en, value: '20K (83.3% Gold)' }],
          },
          {
            value: '18K',
            label: [{ languageCode: LanguageCode.en, value: '18K (75.0% Gold)' }],
          },
          {
            value: '14K',
            label: [{ languageCode: LanguageCode.en, value: '14K (58.5% Gold)' }],
          },
          {
            value: '10K',
            label: [{ languageCode: LanguageCode.en, value: '10K (41.7% Gold)' }],
          },
          {
            value: '9K',
            label: [{ languageCode: LanguageCode.en, value: '9K (37.5% Gold)' }],
          },
          {
            value: 'Traditional',
            label: [
              {
                languageCode: LanguageCode.en,
                value: 'Traditional Gold (সনাতন স্বর্ণ)',
              },
            ],
          },
          {
            value: 'Silver 999',
            label: [
              {
                languageCode: LanguageCode.en,
                value: 'Silver 999 (Fine Silver)',
              },
            ],
          },
          {
            value: 'Silver 925',
            label: [
              {
                languageCode: LanguageCode.en,
                value: 'Silver 925 (Sterling)',
              },
            ],
          },
          {
            value: 'Platinum 950',
            label: [
              {
                languageCode: LanguageCode.en,
                value: 'Platinum 950',
              },
            ],
          },
          {
            value: 'Palladium 950',
            label: [
              {
                languageCode: LanguageCode.en,
                value: 'Palladium 950',
              },
            ],
          },
        ],
        label: [{ languageCode: LanguageCode.en, value: 'Purity / Karat' }],
        description: [
          {
            languageCode: LanguageCode.en,
            value: 'Metal purity / karat standard matching BAJUS rate sheet.',
          },
        ],
      },
      {
        name: 'netWeightGrams',
        type: 'float',
        nullable: true,
        min: 0,
        ui: { tab: 'Jewellery' },
        label: [
          { languageCode: LanguageCode.en, value: 'Net Metal Weight (g)' },
        ],
        description: [
          {
            languageCode: LanguageCode.en,
            value:
              'Pure metal weight in grams excluding gemstones, diamonds, or wax.',
          },
        ],
      },
      {
        name: 'grossWeight',
        type: 'string',
        nullable: true,
        ui: { tab: 'Jewellery' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Gross Weight (incl. stones)',
          },
        ],
      },
      {
        name: 'stoneWeight',
        type: 'string',
        nullable: true,
        ui: { tab: 'Jewellery' },
        label: [
          { languageCode: LanguageCode.en, value: 'Stone / Diamond Weight' },
        ],
      },
      {
        name: 'stoneValue',
        type: 'int',
        nullable: true,
        defaultValue: 0,
        min: 0,
        ui: { component: 'currency-form-input', tab: 'Jewellery' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Stone / Diamond Value',
          },
        ],
        description: [
          {
            languageCode: LanguageCode.en,
            value:
              'Fixed gemstone or diamond valuation in minor currency units (e.g. paisa).',
          },
        ],
      },
      {
        name: 'stoneValueByCurrency',
        type: 'text',
        nullable: true,
        ui: { tab: 'Jewellery' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Stone Value by Currency (JSON)',
          },
        ],
        description: [
          {
            languageCode: LanguageCode.en,
            value:
              'Optional per-currency overrides in minor units, e.g. {"BDT":500000,"INR":350000,"USD":4500}.',
          },
        ],
      },
      {
        name: 'customMakingCharge',
        type: 'int',
        nullable: true,
        min: 0,
        ui: { component: 'currency-form-input', tab: 'Jewellery' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Custom Making Charge Override',
          },
        ],
        description: [
          {
            languageCode: LanguageCode.en,
            value:
              'Optional fixed making charge (minor currency units) that overrides the global default.',
          },
        ],
      },
      {
        name: 'customMakingChargeByCurrency',
        type: 'text',
        nullable: true,
        ui: { tab: 'Jewellery' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Custom Making by Currency (JSON)',
          },
        ],
        description: [
          {
            languageCode: LanguageCode.en,
            value:
              'Optional per-currency making charge overrides in minor units, e.g. {"BDT":150000,"INR":120000,"USD":2500}.',
          },
        ],
      },
      {
        name: 'wastagePercent',
        type: 'float',
        nullable: true,
        min: 0,
        ui: { tab: 'Jewellery' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Wastage / VA (%)',
          },
        ],
        description: [
          {
            languageCode: LanguageCode.en,
            value:
              'Optional wastage / Value Addition percentage on metal value (India retail standard).',
          },
        ],
      },
      {
        name: 'hallmarkCert',
        type: 'string',
        nullable: true,
        public: true,
        ui: { tab: 'Jewellery' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Hallmark Certificate No.',
          },
        ],
      },
      {
        name: 'certifyingBody',
        type: 'string',
        nullable: true,
        public: true,
        ui: { tab: 'Jewellery' },
        options: [
          { value: 'GIA', label: [{ languageCode: LanguageCode.en, value: 'GIA' }] },
          { value: 'IGI', label: [{ languageCode: LanguageCode.en, value: 'IGI' }] },
          { value: 'BIS', label: [{ languageCode: LanguageCode.en, value: 'BIS Hallmark' }] },
          { value: 'SGL', label: [{ languageCode: LanguageCode.en, value: 'SGL' }] },
          { value: 'BAJUS', label: [{ languageCode: LanguageCode.en, value: 'BAJUS' }] },
          { value: 'Other', label: [{ languageCode: LanguageCode.en, value: 'Other' }] },
        ],
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Certifying Body',
          },
        ],
      },
      {
        name: 'certificateUrl',
        type: 'string',
        nullable: true,
        public: true,
        ui: { tab: 'Jewellery' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Certificate URL / PDF Link',
          },
        ],
        description: [
          {
            languageCode: LanguageCode.en,
            value:
              'Optional downloadable certificate PDF or lab verification link.',
          },
        ],
      },
      {
        name: 'buybackEligible',
        type: 'boolean',
        defaultValue: true,
        public: true,
        ui: { tab: 'Jewellery' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Buyback / Exchange Eligible',
          },
        ],
      },
      {
        name: 'buybackDeductionPercent',
        type: 'float',
        nullable: true,
        min: 0,
        max: 100,
        public: true,
        ui: { tab: 'Jewellery' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Buyback Deduction (%)',
          },
        ],
        description: [
          {
            languageCode: LanguageCode.en,
            value:
              'Percentage deducted from live metal value on buyback/exchange (e.g. 10 for 10%).',
          },
        ],
      },
      {
        name: 'hsnCode',
        type: 'string',
        nullable: true,
        ui: { tab: 'Jewellery' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'HSN / Tariff Code',
          },
        ],
        description: [
          {
            languageCode: LanguageCode.en,
            value: 'Optional tax classification code (e.g. 7113 for India GST).',
          },
        ],
      },
    ];

    // 3. Extend OrderLine custom fields for historical rate snapshotting (isolated in "Jewellery Snapshot" tab)
    config.customFields.OrderLine = [
      ...(config.customFields.OrderLine ?? []),
      {
        name: 'snapshotCurrencyCode',
        type: 'string',
        nullable: true,
        readonly: true,
        public: true,
        ui: { tab: 'Jewellery Snapshot' },
        label: [
          { languageCode: LanguageCode.en, value: 'Snapshot Currency Code' },
        ],
      },
      {
        name: 'snapshotMetalType',
        type: 'string',
        nullable: true,
        readonly: true,
        public: true,
        ui: { tab: 'Jewellery Snapshot' },
        label: [
          { languageCode: LanguageCode.en, value: 'Snapshot Metal Type' },
        ],
      },
      {
        name: 'snapshotPurity',
        type: 'string',
        nullable: true,
        readonly: true,
        public: true,
        ui: { tab: 'Jewellery Snapshot' },
        label: [{ languageCode: LanguageCode.en, value: 'Snapshot Purity' }],
      },
      {
        name: 'snapshotNetWeightGrams',
        type: 'float',
        nullable: true,
        readonly: true,
        public: true,
        ui: { tab: 'Jewellery Snapshot' },
        label: [
          { languageCode: LanguageCode.en, value: 'Snapshot Net Weight (g)' },
        ],
      },
      {
        name: 'snapshotRatePerGram',
        type: 'int',
        nullable: true,
        readonly: true,
        public: true,
        ui: { component: 'currency-form-input', tab: 'Jewellery Snapshot' },
        label: [
          { languageCode: LanguageCode.en, value: 'Snapshot Rate / Gram' },
        ],
      },
      {
        name: 'snapshotRatePerBhori',
        type: 'int',
        nullable: true,
        readonly: true,
        public: true,
        ui: { component: 'currency-form-input', tab: 'Jewellery Snapshot' },
        label: [
          { languageCode: LanguageCode.en, value: 'Snapshot Rate / Bhori' },
        ],
      },
      {
        name: 'snapshotMetalValue',
        type: 'int',
        nullable: true,
        readonly: true,
        public: true,
        ui: { component: 'currency-form-input', tab: 'Jewellery Snapshot' },
        label: [
          { languageCode: LanguageCode.en, value: 'Snapshot Metal Value' },
        ],
      },
      {
        name: 'snapshotWastageValue',
        type: 'int',
        nullable: true,
        readonly: true,
        public: true,
        ui: { component: 'currency-form-input', tab: 'Jewellery Snapshot' },
        label: [
          { languageCode: LanguageCode.en, value: 'Snapshot Wastage / VA' },
        ],
      },
      {
        name: 'snapshotMakingCharge',
        type: 'int',
        nullable: true,
        readonly: true,
        public: true,
        ui: { component: 'currency-form-input', tab: 'Jewellery Snapshot' },
        label: [
          { languageCode: LanguageCode.en, value: 'Snapshot Making Charge' },
        ],
      },
      {
        name: 'snapshotStoneValue',
        type: 'int',
        nullable: true,
        readonly: true,
        public: true,
        ui: { component: 'currency-form-input', tab: 'Jewellery Snapshot' },
        label: [
          { languageCode: LanguageCode.en, value: 'Snapshot Stone Value' },
        ],
      },
      {
        name: 'snapshotVatRate',
        type: 'float',
        nullable: true,
        readonly: true,
        public: true,
        ui: { tab: 'Jewellery Snapshot' },
        label: [{ languageCode: LanguageCode.en, value: 'Snapshot VAT Rate %' }],
      },
      {
        name: 'snapshotVatAmount',
        type: 'int',
        nullable: true,
        readonly: true,
        public: true,
        ui: { component: 'currency-form-input', tab: 'Jewellery Snapshot' },
        label: [
          { languageCode: LanguageCode.en, value: 'Snapshot VAT Amount' },
        ],
      },
      {
        name: 'snapshotTotalPrice',
        type: 'int',
        nullable: true,
        readonly: true,
        public: true,
        ui: { component: 'currency-form-input', tab: 'Jewellery Snapshot' },
        label: [
          { languageCode: LanguageCode.en, value: 'Snapshot Total Price' },
        ],
      },
      {
        name: 'snapshotEffectiveDate',
        type: 'string',
        nullable: true,
        readonly: true,
        public: true,
        ui: { tab: 'Jewellery Snapshot' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Snapshot BAJUS Effective Date',
          },
        ],
      },
      {
        name: 'snapshotHallmarkCert',
        type: 'string',
        nullable: true,
        readonly: true,
        public: true,
        ui: { tab: 'Jewellery Snapshot' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Snapshot Hallmark Certificate No.',
          },
        ],
      },
      {
        name: 'snapshotCertifyingBody',
        type: 'string',
        nullable: true,
        readonly: true,
        public: true,
        ui: { tab: 'Jewellery Snapshot' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Snapshot Certifying Body',
          },
        ],
      },
      {
        name: 'snapshotCertificateUrl',
        type: 'string',
        nullable: true,
        readonly: true,
        public: true,
        ui: { tab: 'Jewellery Snapshot' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Snapshot Certificate URL',
          },
        ],
      },
      // 4. Customer personalization fields (editable on OrderLine)
      {
        name: 'engravingText',
        type: 'string',
        nullable: true,
        length: 60,
        public: true,
        ui: { tab: 'Jewellery Personalization' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Engraving Text',
          },
        ],
      },
      {
        name: 'customSizingNote',
        type: 'string',
        nullable: true,
        length: 120,
        public: true,
        ui: { tab: 'Jewellery Personalization' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Custom Ring / Chain Size Note',
          },
        ],
      },
      {
        name: 'giftMessage',
        type: 'string',
        nullable: true,
        length: 255,
        public: true,
        ui: { tab: 'Jewellery Personalization' },
        label: [
          {
            languageCode: LanguageCode.en,
            value: 'Gift Message',
          },
        ],
      },
    ];

    // 4. Register dynamic price calculation strategies
    const existingOrderItemStrategy =
      config.orderOptions?.orderItemPriceCalculationStrategy;
    config.orderOptions = {
      ...config.orderOptions,
      orderItemPriceCalculationStrategy: new JewelleryOrderItemPriceStrategy(
        existingOrderItemStrategy,
      ),
    };
    config.catalogOptions = {
      ...config.catalogOptions,
      productVariantPriceCalculationStrategy: new JewelleryVariantPriceStrategy(),
    };

    return config;
  },
  compatibility: '^3.0.0',
})
export class JewelleryPricePlugin {
  static options: JewelleryPricePluginOptions = {};

  /**
   * Initialize the plugin with deployment-specific options from `vendure-config.ts`.
   * Do not read `process.env` inside the plugin.
   */
  static init(
    options: JewelleryPricePluginOptions = {},
  ): typeof JewelleryPricePlugin {
    this.options = options;
    return JewelleryPricePlugin;
  }
}
