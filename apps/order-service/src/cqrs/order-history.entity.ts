import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('order_history')
export class OrderHistory {
  @PrimaryColumn()
  orderId: string;

  @Column()
  customerId: string;

  @Column()
  restaurantId: string;

  @Column('decimal', { precision: 10, scale: 2 })
  totalAmount: number;

  @Column() // PLACED, PAID, CONFIRMED, ASSIGNED, COMPLETED, CANCELLED
  status: string;

  @Column({ nullable: true })
  riderName: string;

  @Column('jsonb')
  items: Array<{ name: string; quantity: number }>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
