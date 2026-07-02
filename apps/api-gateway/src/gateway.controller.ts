import { Controller, Post, Get, Body, Param, Req, Res, Headers, Logger, HttpStatus, HttpException } from '@nestjs/common';
import { Request, Response } from 'express';
import * as http from 'http';

@Controller('api')
export class GatewayController {
  private readonly logger = new Logger(GatewayController.name);

  // Mock data for aggregation
  private readonly mockRestaurants = [
    { id: 'R1', name: 'Pizza Palace', cuisine: 'Italian', rating: 4.5 },
    { id: 'R2', name: 'Biryani Bowl', cuisine: 'Indian', rating: 4.8 },
    { id: 'R3', name: 'Burger Hub', cuisine: 'American', rating: 4.2 },
    { id: 'closed-restaurant', name: 'Midnight Diner (Simulates Closed)', cuisine: 'Fast Food', rating: 3.9 },
    { id: 'no-riders', name: 'Busy Cafe (Simulates No Riders)', cuisine: 'Beverages', rating: 4.1 },
  ];

  private readonly mockOffers = [
    { code: 'WELCOME50', description: '50% off on your first order', discountPercentage: 50 },
    { code: 'BITE30', description: '30% off up to ₹100', discountPercentage: 30 },
  ];

  // 1. GATEWAY ROUTING: Forward Order placement
  @Post('orders')
  async createOrder(@Body() body: any, @Headers('authorization') auth: string) {
    this.logger.log(`GATEWAY AUTH: Checking credentials...`);
    if (!auth) {
      this.logger.warn('GATEWAY AUTH: Missing token');
      throw new HttpException('Unauthorized: Missing auth token', HttpStatus.UNAUTHORIZED);
    }
    this.logger.log(`GATEWAY ROUTING: Proxying POST to Order Service`);

    try {
      const response = await fetch('http://localhost:3001/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        throw new Error('Failed to contact order service');
      }

      return await response.json();
    } catch (err) {
      throw new HttpException(err.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  // 2. REQUEST AGGREGATION: Get Home page details (Restaurants + Offers + Recent Orders)
  @Get('home')
  async getHomeData() {
    this.logger.log(`GATEWAY AGGREGATION: Combining data from Restaurant, Offer, and Order services`);

    let recentOrders = [];
    try {
      // Fetch recent orders from Order Service
      const response = await fetch('http://localhost:3001/orders');
      if (response.ok) {
        recentOrders = await response.json();
      }
    } catch (err) {
      this.logger.error(`GATEWAY AGGREGATION ERROR: Order Service offline: ${err.message}`);
    }

    return {
      restaurants: this.mockRestaurants,
      offers: this.mockOffers,
      recentOrders: recentOrders.slice(0, 5), // return top 5 recent orders
    };
  }

  // 3. GATEWAY ROUTING: Forward Order History
  @Get('orders')
  async getOrderHistory() {
    this.logger.log(`GATEWAY ROUTING: Proxying GET order history to Order Service`);
    try {
      const response = await fetch('http://localhost:3001/orders');
      return await response.json();
    } catch (err) {
      throw new HttpException(err.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  // 4. GATEWAY ROUTING: Forward Audit Logs / Event Store
  @Get('orders/events')
  async getAllEvents() {
    this.logger.log(`GATEWAY ROUTING: Proxying GET all events to Order Service`);
    try {
      const response = await fetch('http://localhost:3001/orders/events');
      return await response.json();
    } catch (err) {
      throw new HttpException(err.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  // 5. GATEWAY ROUTING: Forward Rehydrated State
  @Get('orders/:id/state')
  async getOrderState(@Param('id') orderId: string) {
    this.logger.log(`GATEWAY ROUTING: Proxying GET order state to Order Service for ${orderId}`);
    try {
      const response = await fetch(`http://localhost:3001/orders/${orderId}/state`);
      return await response.json();
    } catch (err) {
      throw new HttpException(err.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  // 6. GATEWAY ROUTING: Forward Order Events
  @Get('orders/:id/events')
  async getOrderEvents(@Param('id') orderId: string) {
    this.logger.log(`GATEWAY ROUTING: Proxying GET order events to Order Service for ${orderId}`);
    try {
      const response = await fetch(`http://localhost:3001/orders/${orderId}/events`);
      return await response.json();
    } catch (err) {
      throw new HttpException(err.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  // 7. STREAM PROXYING: Server-Sent Events (SSE) Proxy for Real-Time UI update
  @Get('orders/sse')
  sseProxy(@Req() req: Request, @Res() res: Response) {
    this.logger.log('GATEWAY SSE PROXY: Client connected. Forwarding stream from Order Service...');
    
    // Set headers for Server-Sent Events
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const proxyReq = http.request('http://localhost:3001/orders/sse', (proxyRes) => {
      proxyRes.on('data', (chunk) => {
        res.write(chunk);
      });

      proxyRes.on('end', () => {
        this.logger.log('GATEWAY SSE PROXY: Order Service closed stream');
        res.end();
      });
    });

    proxyReq.on('error', (err) => {
      this.logger.error(`GATEWAY SSE PROXY ERROR: ${err.message}`);
      res.end();
    });

    req.on('close', () => {
      this.logger.log('GATEWAY SSE PROXY: Client disconnected. Aborting upstream connection.');
      proxyReq.destroy();
    });

    proxyReq.end();
  }
}
