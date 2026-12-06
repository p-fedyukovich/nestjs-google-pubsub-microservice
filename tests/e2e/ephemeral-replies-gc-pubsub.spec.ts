import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PubSub } from '@google-cloud/pubsub';
import request from 'supertest';
import { GCPubSubServer } from '../../lib';
import { GCPubSubEphemeralController } from '../src/gc-pubsub-ephemeral.controller';

const CLIENT_CONFIG = {
  apiEndpoint: 'localhost:8681',
  projectId: 'microservice',
};

describe('GC PubSub transport: ephemeral replies', () => {
  let server;
  let app: INestApplication;
  let controller: GCPubSubEphemeralController;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      controllers: [GCPubSubEphemeralController],
    }).compile();

    app = module.createNestApplication();
    server = app.getHttpAdapter().getInstance();
    controller = app.get(GCPubSubEphemeralController);

    app.connectMicroservice({
      strategy: new GCPubSubServer({
        client: CLIENT_CONFIG,
        topic: 'ephemeral_test_topic',
        subscription: 'ephemeral_test_subscription',
      }),
    });

    await app.startAllMicroservices();
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
  });

  it('should answer every request of instances that share one configuration', async () => {
    const requests = Array.from({ length: 10 }, (_, i) => {
      const values = [i, i + 1, i + 2];
      return request(server)
        .post(`/send/${i % 2}`)
        .send(values)
        .expect(200, { sum: 3 * i + 3 });
    });

    await Promise.all(requests);

    const [a, b] = controller.clients.map((client) => client['replyTopicName']);
    expect(a).to.match(/^ephemeral_test_reply_topic-/);
    expect(b).to.match(/^ephemeral_test_reply_topic-/);
    expect(a).to.not.eq(b);
  });

  it('should delete the reply topics and subscriptions on close', async () => {
    await request(server).post('/send/0').send([1, 2]).expect(200);
    await request(server).post('/send/1').send([3, 4]).expect(200);
    const names = controller.clients.map((client) => ({
      topic: client['replyTopicName'],
      subscription: client['replySubscriptionName'],
    }));

    const pubsub = new PubSub(CLIENT_CONFIG);
    try {
      for (const { topic, subscription } of names) {
        expect((await pubsub.topic(topic).exists())[0]).to.be.true;
        expect((await pubsub.subscription(subscription).exists())[0]).to.be
          .true;
      }

      await app.close();
      app = undefined;

      for (const { topic, subscription } of names) {
        expect((await pubsub.topic(topic).exists())[0]).to.be.false;
        expect((await pubsub.subscription(subscription).exists())[0]).to.be
          .false;
      }
    } finally {
      await pubsub.close();
    }
  });
});
