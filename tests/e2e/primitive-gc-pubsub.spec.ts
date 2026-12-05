import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { GCPubSubServer } from '../../lib';
import { GCPubSubPrimitiveController } from '../src/gc-pubsub-primitive.controller';

const PAYLOADS = [0, 5, '', 'hello', false, true];

async function waitFor(condition: () => boolean, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (!condition() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe('GC PubSub transport: primitive payloads', () => {
  for (const useAttributes of [false, true]) {
    describe(`useAttributes=${useAttributes}`, () => {
      let server;
      let app: INestApplication;

      beforeEach(async () => {
        GCPubSubPrimitiveController.RECEIVED = [];
        GCPubSubPrimitiveController.USE_ATTRIBUTES = useAttributes;

        const module = await Test.createTestingModule({
          controllers: [GCPubSubPrimitiveController],
        }).compile();

        app = module.createNestApplication();
        server = app.getHttpAdapter().getInstance();

        app.connectMicroservice({
          strategy: new GCPubSubServer({
            client: {
              apiEndpoint: 'localhost:8681',
              projectId: 'microservice',
            },
            topic: 'primitive_test_topic',
            subscription: 'primitive_test_subscription',
          }),
        });

        await app.startAllMicroservices();
        await app.init();
      });

      afterEach(async () => {
        await app.close();
      });

      it('should deliver events with primitive payloads', async () => {
        for (const value of PAYLOADS) {
          await request(server).post('/emit').send({ value }).expect(200);
        }

        const received = GCPubSubPrimitiveController.RECEIVED;
        await waitFor(() => received.length >= PAYLOADS.length);

        expect(received).to.have.members(PAYLOADS);
        expect(received).to.have.lengthOf(PAYLOADS.length);
      });

      for (const value of PAYLOADS) {
        it(`should send a request with ${JSON.stringify(value)} as its payload`, () => {
          return request(server)
            .post('/send')
            .send({ value })
            .expect(200, { echoed: value });
        });
      }
    });
  }
});
