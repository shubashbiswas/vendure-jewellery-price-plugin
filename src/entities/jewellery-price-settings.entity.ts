import { DeepPartial, VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';
import { QuoteUnit } from '../constants';
import { MakingChargeType, VatPricingMode } from '../types';

/**
 * Configuration entity for making charge, wastage (VA),
 * tax rules (BD NBR VAT / India GST / Global VAT), and regional UI display labels.
 * Scoped by `channelScope` (`'__global__'` fallback or `String(channel.id)` override in multi-tenant mode).
 */
@Entity('jewellery_price_settings')
@Index(['channelScope', 'currencyCode'])
export class JewelleryPriceSettings extends VendureEntity {
  constructor(input?: DeepPartial<JewelleryPriceSettings>) {
    super(input);
  }

  @Column({ type: 'varchar', length: 128, default: 'singleton', unique: true })
  key: string;

  @Column({ type: 'varchar', length: 64, default: '__global__' })
  channelScope: string;

  /**
   * Optional ISO 4217 currency code scoping this settings record (e.g. "BDT", "INR", "USD").
   * Null indicates the global fallback singleton settings.
   */
  @Column({ type: 'varchar', length: 8, nullable: true })
  currencyCode: string | null;

  @Column({ type: 'varchar', length: 32, default: 'percentage' })
  makingChargeType: MakingChargeType;

  @Column({ type: 'decimal', precision: 14, scale: 4, default: 12 })
  makingChargeValue: number;

  @Column({ type: 'decimal', precision: 6, scale: 2, default: 0 })
  defaultWastagePercent: number;

  @Column({ type: 'boolean', default: true })
  enableGovtVat: boolean;

  @Column({ type: 'decimal', precision: 6, scale: 2, default: 5 })
  govtVatRate: number;

  /**
   * When true, `govtVatRate` applies to (metal + wastage + stone) while
   * `makingChargeTaxRate` applies separately to making charge (common for India GST job-work billing).
   */
  @Column({ type: 'boolean', default: false })
  enableSplitTax: boolean;

  @Column({ type: 'decimal', precision: 6, scale: 2, default: 5 })
  makingChargeTaxRate: number;

  @Column({ type: 'varchar', length: 16, default: 'inclusive' })
  vatPricingMode: VatPricingMode;

  @Column({ type: 'varchar', length: 32, nullable: true })
  effectiveDate: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  circularNote: string | null;

  @Column({ type: 'varchar', length: 8, default: '৳' })
  currencySymbol: string;

  @Column({ type: 'varchar', length: 64, default: 'BAJUS' })
  rateSourceLabel: string;

  @Column({ type: 'varchar', length: 64, default: 'NBR VAT' })
  taxLabel: string;

  @Column({ type: 'varchar', length: 16, default: 'bhori' })
  quoteUnit: QuoteUnit;

  @Column({ type: 'boolean', default: true })
  enableRateHistory: boolean;

  /**
   * Comma-separated ISO 4217 currencies enabled for rate history recording
   * (e.g. "BDT,INR,USD"). Null or empty means all currencies are recorded.
   */
  @Column({ type: 'varchar', length: 255, nullable: true })
  allowedCurrencies: string | null;
}
