import { DeepPartial, VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';
import { MetalType } from '../types';

/**
 * Stores live precious metal rates scoped by `(channelScope, metalType, purity, currencyCode)`.
 * `'__global__'` stores platform-wide defaults (and all rates in single-tenant mode);
 * non-default channels in multi-tenant mode store editable overrides under `String(channel.id)`.
 */
@Entity('jewellery_metal_rate')
@Index(['channelScope', 'metalType', 'purity', 'currencyCode'], { unique: true })
export class MetalRate extends VendureEntity {
  constructor(input?: DeepPartial<MetalRate>) {
    super(input);
  }

  @Column({ type: 'varchar', length: 64, default: '__global__' })
  channelScope: string;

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
