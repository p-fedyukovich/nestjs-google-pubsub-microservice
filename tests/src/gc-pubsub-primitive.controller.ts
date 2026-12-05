import {
  Body,
  Controller,
  HttpCode,
  OnApplicationShutdown,
  Post,
} from '@nestjs/common';
import {
  ClientProxy,
  EventPattern,
  MessagePattern,
  Payload,
} from '@nestjs/microservices';
import { lastValueFrom, Observable } from 'rxjs';
import { GCPubSubClient } from '../../lib';

@Controller()
export class GCPubSubPrimitiveController implements OnApplicationShutdown {
  static RECEIVED: unknown[] = [];
  // Read when the controller is created, so set it before compiling the module
  static USE_ATTRIBUTES = false;

  client: ClientProxy;

  constructor() {
    this.client = new GCPubSubClient({
      client: {
        apiEndpoint: 'localhost:8681',
        projectId: 'microservice',
      },
      topic: 'primitive_test_topic',
      replyTopic: 'primitive_test_reply_topic',
      replySubscription: 'primitive_test_reply_subscription',
      useAttributes: GCPubSubPrimitiveController.USE_ATTRIBUTES,
    });
  }

  onApplicationShutdown() {
    return this.client.close();
  }

  @Post('emit')
  @HttpCode(200)
  async emit(@Body() { value }: { value: unknown }): Promise<void> {
    await lastValueFrom(this.client.emit('primitive_event', value));
  }

  @Post('send')
  @HttpCode(200)
  send(@Body() { value }: { value: unknown }): Observable<unknown> {
    return this.client.send('primitive_echo', value);
  }

  @EventPattern('primitive_event')
  handleEvent(@Payload() data: unknown) {
    GCPubSubPrimitiveController.RECEIVED.push(data);
  }

  @MessagePattern('primitive_echo')
  echo(@Payload() data: unknown) {
    return { echoed: data };
  }
}
