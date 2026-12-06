import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PubSub } from '@google-cloud/pubsub';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { ALREADY_EXISTS, GCPubSubServer } from '../../lib';
import { GCPubSubTimeoutController } from '../src/gc-pubsub-timeout.controller';

const CLIENT_CONFIG = {
  apiEndpoint: 'localhost:8681',
  projectId: 'microservice',
};
const TOPIC = 'timeout_test_topic';
const SUBSCRIPTION = 'timeout_test_subscription';

async function waitFor(condition: () => boolean, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (!condition() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function ignoreAlreadyExists(create: Promise<unknown>) {
  try {
    await create;
  } catch (error: any) {
    if (error.code !== ALREADY_EXISTS) {
      throw error;
    }
  }
}

describe('GC PubSub transport: timeout', () => {
  beforeAll(async () => {
    // Messages published while no server listens are kept only by an existing
    // subscription
    const pubsub = new PubSub(CLIENT_CONFIG);
    try {
      await ignoreAlreadyExists(pubsub.createTopic(TOPIC));
      await ignoreAlreadyExists(pubsub.createSubscription(TOPIC, SUBSCRIPTION));
    } finally {
      await pubsub.close();
    }
  });

  for (const useAttributes of [false, true]) {
    describe(`useAttributes=${useAttributes}`, () => {
      let server;
      let app: INestApplication;

      // Started apart from the app, so that requests can expire before it
      // receives them
      const startServer = async () => {
        app.connectMicroservice({
          strategy: new GCPubSubServer({
            client: CLIENT_CONFIG,
            topic: TOPIC,
            subscription: SUBSCRIPTION,
          }),
        });
        await app.startAllMicroservices();
      };

      beforeEach(async () => {
        GCPubSubTimeoutController.HANDLED = [];
        GCPubSubTimeoutController.USE_ATTRIBUTES = useAttributes;

        const module = await Test.createTestingModule({
          controllers: [GCPubSubTimeoutController],
        }).compile();

        app = module.createNestApplication();
        server = app.getHttpAdapter().getInstance();
        await app.init();
      });

      afterEach(async () => {
        await app.close();
      });

      it('should answer a request received in time', async () => {
        await startServer();

        await request(server).post('/send').send([1, 2, 3]).expect(200, '6');
      });

      it('should fail a request that times out, and drop expired messages without handling them', async () => {
        const run = randomUUID();

        await request(server)
          .post('/send-expiring')
          .send({ data: [1, 2], timeout: 300 })
          .expect(200, { timedOut: true });
        await request(server)
          .post('/emit')
          .send({ name: `stale-${run}`, timeout: 300 })
          .expect(200);
        await sleep(500);
        // Published after the expired ones: once it is handled, they have
        // most likely been received as well
        await request(server)
          .post('/emit')
          .send({ name: `fresh-${run}`, timeout: 60000 })
          .expect(200);

        await startServer();

        const handled = GCPubSubTimeoutController.HANDLED;
        await waitFor(() => handled.includes(`fresh-${run}`));
        await sleep(500);

        expect(handled).to.include(`fresh-${run}`);
        expect(handled).to.not.include(`stale-${run}`);
        expect(handled).to.not.include('request');
      });
    });
  }
});
