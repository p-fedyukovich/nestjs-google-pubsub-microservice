import {
  Body,
  Controller,
  HttpCode,
  OnApplicationShutdown,
  Param,
  Post,
} from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { Observable } from 'rxjs';
import { GCPubSubClient } from '../../lib';

const createClient = () =>
  new GCPubSubClient({
    client: {
      apiEndpoint: 'localhost:8681',
      projectId: 'microservice',
    },
    topic: 'ephemeral_test_topic',
    // The same names for both instances, as in a deployment of identical
    // replicas
    replyTopic: 'ephemeral_test_reply_topic',
    replySubscription: 'ephemeral_test_reply_subscription',
    ephemeralReplies: true,
  });

@Controller()
export class GCPubSubEphemeralController implements OnApplicationShutdown {
  // Two client instances with one configuration
  clients = [createClient(), createClient()];

  onApplicationShutdown() {
    return Promise.all(this.clients.map((client) => client.close()));
  }

  @Post('send/:instance')
  @HttpCode(200)
  send(
    @Param('instance') instance: string,
    @Body() data: number[],
  ): Observable<{ sum: number }> {
    return this.clients[Number(instance)].send('ephemeral_sum', data);
  }

  @MessagePattern('ephemeral_sum')
  async sum(@Payload() data: number[]) {
    // Keeps the requests of both instances in flight at the same time
    await new Promise((resolve) => setTimeout(resolve, 50));
    return { sum: data.reduce((a, b) => a + b) };
  }
}
