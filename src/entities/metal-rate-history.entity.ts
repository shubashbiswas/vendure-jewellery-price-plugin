import { DeepPartial, VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';
import { MetalType } from '../types';

/**
 * Immutable audit record for every precious-metal rate change.
 */
@Entity({ name: 'jewellery_metal_rate_history' })
@Index(['channelScope', 'currencyCode', 'metalType', 'purity'])
export class MetalRateHistory extends VendureEntity {
  constructor(input?: DeepPartial<MetalRateHistory>) {
    super(input);
  }

  @Column({ type: 'varchar', length: 64, default: '__global__' })
  channelScope!: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  metalRateId?: string | null;

  @Column({ type: 'varchar', length: 32 })
  metalType!: MetalType;

  @Column({ type: 'varchar', length: 64 })
  purity!: string;

  @Column({ type: 'varchar', length: 8 })
  currencyCode!: string;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 4,
    nullable: true,
    transformer: {
      to: (value?: number | null) => value,
      from: (value: string | null) => (value === null ? null : Number(value)),
    },
  })
  previousRatePerGram?: number | null;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 4,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  newRatePerGram!: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 4,
    default: 0,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => Number(value),
    },
  })
  deltaPerGram!: number;

  @Column({
    type: 'numeric',
    precision: 8,
    scale: 2,
    nullable: true,
    transformer: {
      to: (value?: number | null) => value,
      from: (value: string | null) => (value === null ? null : Number(value)),
    },
  })
  changePercent?: number | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  effectiveDate?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  circularNote?: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  changedByUserId?: string | null;
}
