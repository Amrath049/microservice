import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn } from 'typeorm';

@Entity()
export class RestaurantConfirmation {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  orderId: string;

  @Column()
  restaurantId: string;

  @Column({ default: 'CONFIRMED' }) // CONFIRMED, CANCELLED
  status: string;

  @CreateDateColumn()
  createdAt: Date;
}
