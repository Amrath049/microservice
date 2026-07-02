import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn } from 'typeorm';

@Entity('events')
export class EventEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  orderId: string;

  @Column()
  type: string; // OrderPlaced, PaymentAuthorized, RestaurantAccepted, RiderAssigned, etc.

  @Column('jsonb')
  payload: any;

  @CreateDateColumn()
  timestamp: Date;
}
