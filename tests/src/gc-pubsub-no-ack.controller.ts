import { Controller, OnApplicationShutdown, Post } from '@nestjs/common';
import { ClientProxy, MessagePattern } from '@nestjs/microservices';
import { Observable } from 'rxjs';
import { GCPubSubClient } from '../../lib';

@Controller()
export class GCPubSubNoAckController implements OnApplicationShutdown {
  client: ClientProxy;

  constructor() {
    this.client = new GCPubSubClient({
      client: {
        apiEndpoint: 'localhost:8681',
        projectId: 'microservice',
      },
      topic: 'no_ack_test_topic',
      replyTopic: 'no_ack_test_reply_topic',
      replySubscription: 'no_ack_test_reply_subscription',
      // The same options object as a server that acks manually. The client
      // must still ack its replies: with only two outstanding messages
      // allowed, unacked replies would block the third one
      noAck: false,
      subscriber: { flowControl: { maxMessages: 2 } },
      requestTimeout: 5000,
    });
  }

  onApplicationShutdown() {
    return this.client.close();
  }

  @Post('send')
  send(): Observable<string> {
    return this.client.send('no_ack_ping', {});
  }

  @MessagePattern('no_ack_ping')
  ping() {
    return 'pong';
  }
}
