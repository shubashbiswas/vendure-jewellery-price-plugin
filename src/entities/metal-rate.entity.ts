import { DeepPartial, VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';
import { MetalType } from '../types';

/**
 * Stores live precious metal rates scoped by `(metalType, purity, currencyCode)`
 * so a single Vendure instance can serve Bangladesh (BDT), India (INR), and
 * global markets (USD/AED/GBP/EUR) simultaneously.
 */
@Entity('jewellery_metal_rate')
@Index(['metalType', 'purity', 'currencyCode'], { unique: true })
export class MetalRate extends VendureEntity {
  constructor(input?: DeepPartial<MetalRate>) {
    super(input);
  }

  @Column({ type: 'varchar', length: 32 })
  metalType: MetalType;

  @Column({ type: 'varchar', length: 64 })
  purity: string;

  @Column({ type: 'varchar', length: 128 })
  displayName: string;

  @Column({ type: 'varchar', length: 128, default: '' })
  purityLabel: string;

  @Column({ type: 'decimal', precision: 14, scale: 4 })
  ratePerGram: number;

  @Column({ type: 'varchar', length: 8, default: 'BDT' })
  currencyCode: string;

  @Column({ type: 'varchar', length: 32, nullable: true })
  effectiveDate: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  circularNote: string | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;
}
