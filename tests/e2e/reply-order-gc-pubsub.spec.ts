import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { GCPubSubServer } from '../../lib';
import { GCPubSubController } from '../src/gc-pubsub.controller';

/**
 * Publishes the last reply of a stream before the others, as Pub/Sub may
 * deliver them, to check that the client still emits every value in order.
 */
class ReorderingGCPubSubServer extends GCPubSubServer {
  private readonly heldReplies = new Map<
    string,
    Array<[any, { stream: string; seq: number }]>
  >();

  public async sendMessage<T = any>(
    message: T,
    replyTo: string,
    id: string,
    position?: { stream: string; seq: number },
  ): Promise<void> {
    const held = this.heldReplies.get(id) ?? [];
    if (!(message as any).isDisposed) {
      held.push([message, position]);
      this.heldReplies.set(id, held);
      return;
    }
    this.heldReplies.delete(id);

    await super.sendMessage(message, replyTo, id, position);
    for (const [reply, replyPosition] of held.reverse()) {
      await super.sendMessage(reply, replyTo, id, replyPosition);
    }
  }
}

describe('GC PubSub transport, replies of a stream out of order', () => {
  let server;
  let app: INestApplication;

  for (const useAttributes of [false, true]) {
    describe(`useAttributes=${useAttributes}`, () => {
      beforeEach(async () => {
        GCPubSubController.USE_ATTRIBUTES = useAttributes;

        const module = await Test.createTestingModule({
          controllers: [GCPubSubController],
        }).compile();

        app = module.createNestApplication();
        server = app.getHttpAdapter().getInstance();

        app.connectMicroservice({
          strategy: new ReorderingGCPubSubServer({
            client: {
              apiEndpoint: 'localhost:8681',
              projectId: 'microservice',
            },
          }),
        });
        await app.startAllMicroservices();
        await app.init();
      });

      it(`/POST (streaming)`, () => {
        return request(server)
          .post('/stream')
          .send([1, 2, 3, 4, 5])
          .expect(200, '15');
      });

      afterEach(async () => {
        await app.close();
      });
    });
  }
});
