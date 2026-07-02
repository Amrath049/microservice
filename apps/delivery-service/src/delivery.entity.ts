import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn } from 'typeorm';

@Entity()
export class DeliveryAssignment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  orderId: string;

  @Column({ nullable: true })
  riderName: string;

  @Column({ default: 'ASSIGNED' }) // ASSIGNED, RELEASED
  status: string;

  @CreateDateColumn()
  createdAt: Date;
}
