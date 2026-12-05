import {
  Body,
  Controller,
  HttpCode,
  OnApplicationBootstrap,
  OnApplicationShutdown,
  Post,
} from '@nestjs/common';
import {
  Ctx,
  EventPattern,
  MessagePattern,
  Payload,
} from '@nestjs/microservices';
import { lastValueFrom, Observable } from 'rxjs';
import {
  GCPubSubClient,
  GCPubSubContext,
  GCPubSubRecordBuilder,
} from '../../lib';

export interface ReceivedRecord {
  value: number;
  tenant: string;
  orderingKey: string;
}

@Controller()
export class GCPubSubRecordController
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  static RECEIVED: ReceivedRecord[] = [];
  // Read when the controller is created, so set it before compiling the module
  static USE_ATTRIBUTES = false;

  client: GCPubSubClient;

  constructor() {
    this.client = new GCPubSubClient({
      client: {
        apiEndpoint: 'localhost:8681',
        projectId: 'microservice',
      },
      topic: 'record_test_topic',
      replyTopic: 'record_test_reply_topic',
      replySubscription: 'record_test_reply_subscription',
      useAttributes: GCPubSubRecordController.USE_ATTRIBUTES,
    });
  }

  // Connected up front: the events below are emitted at once, and the
  // first emit would otherwise wait for the connection while the others
  // are published
  onApplicationBootstrap() {
    return this.client.connect();
  }

  onApplicationShutdown() {
    return this.client.close();
  }

  @Post('emit-ordered')
  @HttpCode(200)
  async emitOrdered(@Body() data: number[]): Promise<void> {
    // Emitted at once, not one after another, so that only the ordering
    // key keeps them in order
    await Promise.all(
      data.map((value) =>
        lastValueFrom(
          this.client.emit(
            'record_event',
            new GCPubSubRecordBuilder({ value })
              .setOptions({
                attributes: { tenant: 'acme' },
                orderingKey: 'record-key',
              })
              .build(),
          ),
        ),
      ),
    );
  }

  @Post('send')
  @HttpCode(200)
  send(@Body() data: number[]): Observable<{ sum: number; tenant: string }> {
    return this.client.send(
      'record_sum',
      new GCPubSubRecordBuilder(data)
        .setOptions({ attributes: { tenant: 'acme' } })
        .build(),
    );
  }

  @EventPattern('record_event')
  handleEvent(
    @Payload() data: { value: number },
    @Ctx() context: GCPubSubContext,
  ) {
    const message = context.getMessage();
    GCPubSubRecordController.RECEIVED.push({
      value: data.value,
      tenant: message.attributes.tenant,
      orderingKey: message.orderingKey,
    });
  }

  @MessagePattern('record_sum')
  sum(@Payload() data: number[], @Ctx() context: GCPubSubContext) {
    return {
      sum: data.reduce((a, b) => a + b),
      tenant: context.getMessage().attributes.tenant,
    };
  }
}
