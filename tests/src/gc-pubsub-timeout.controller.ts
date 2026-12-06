import {
  Body,
  Controller,
  HttpCode,
  OnApplicationBootstrap,
  OnApplicationShutdown,
  Post,
} from '@nestjs/common';
import { EventPattern, MessagePattern, Payload } from '@nestjs/microservices';
import { lastValueFrom, Observable, TimeoutError } from 'rxjs';
import { GCPubSubClient, GCPubSubRecord } from '../../lib';

@Controller()
export class GCPubSubTimeoutController
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  // What the handlers below ran for: 'request', or the name of an event
  static HANDLED: string[] = [];
  // Read when the controller is created, so set it before compiling the module
  static USE_ATTRIBUTES = false;

  client: GCPubSubClient;

  constructor() {
    this.client = new GCPubSubClient({
      client: {
        apiEndpoint: 'localhost:8681',
        projectId: 'microservice',
      },
      topic: 'timeout_test_topic',
      replyTopic: 'timeout_test_reply_topic',
      replySubscription: 'timeout_test_reply_subscription',
      useAttributes: GCPubSubTimeoutController.USE_ATTRIBUTES,
      requestTimeout: 5000,
    });
  }

  onApplicationBootstrap() {
    return this.client.connect();
  }

  onApplicationShutdown() {
    return this.client.close();
  }

  @Post('send')
  @HttpCode(200)
  send(@Body() data: number[]): Observable<number> {
    return this.client.send('timeout_sum', data);
  }

  @Post('send-expiring')
  @HttpCode(200)
  async sendExpiring(
    @Body() { data, timeout }: { data: number[]; timeout: number },
  ): Promise<{ timedOut: boolean }> {
    try {
      await lastValueFrom(
        this.client.send('timeout_sum', new GCPubSubRecord(data, { timeout })),
      );
      return { timedOut: false };
    } catch (err) {
      if (err instanceof TimeoutError) {
        return { timedOut: true };
      }
      throw err;
    }
  }

  @Post('emit')
  @HttpCode(200)
  async emit(
    @Body() { name, timeout }: { name: string; timeout?: number },
  ): Promise<void> {
    await lastValueFrom(
      this.client.emit('timeout_event', new GCPubSubRecord(name, { timeout })),
    );
  }

  @MessagePattern('timeout_sum')
  sum(@Payload() data: number[]) {
    GCPubSubTimeoutController.HANDLED.push('request');
    return data.reduce((a, b) => a + b);
  }

  @EventPattern('timeout_event')
  handleEvent(@Payload() name: string) {
    GCPubSubTimeoutController.HANDLED.push(name);
  }
}
