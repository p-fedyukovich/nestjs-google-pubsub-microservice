import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PubSub } from '@google-cloud/pubsub';
import request from 'supertest';
import { GCPubSubServer } from '../../lib';
import { GCPubSubRecordController } from '../src/gc-pubsub-record.controller';

const CLIENT_CONFIG = {
  apiEndpoint: 'localhost:8681',
  projectId: 'microservice',
};

const VALUES = Array.from({ length: 20 }, (_, i) => i);

async function waitFor(condition: () => boolean, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (!condition() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe('GC PubSub transport: records', () => {
  for (const useAttributes of [false, true]) {
    describe(`useAttributes=${useAttributes}`, () => {
      let server;
      let app: INestApplication;

      beforeEach(async () => {
        GCPubSubRecordController.RECEIVED = [];
        GCPubSubRecordController.USE_ATTRIBUTES = useAttributes;

        const module = await Test.createTestingModule({
          controllers: [GCPubSubRecordController],
        }).compile();

        app = module.createNestApplication();
        server = app.getHttpAdapter().getInstance();

        app.connectMicroservice({
          strategy: new GCPubSubServer({
            client: CLIENT_CONFIG,
            topic: 'record_test_topic',
            subscription: 'record_test_subscription',
            enableMessageOrdering: true,
          }),
        });

        await app.startAllMicroservices();
        await app.init();
      });

      afterEach(async () => {
        await app.close();
      });

      it('should deliver events with their attributes and ordering key, in order', async () => {
        await request(server).post('/emit-ordered').send(VALUES).expect(200);

        const received = GCPubSubRecordController.RECEIVED;
        await waitFor(() => received.length >= VALUES.length);

        expect(received.map(({ value }) => value)).to.eql(VALUES);
        for (const { tenant, orderingKey } of received) {
          expect(tenant).to.eq('acme');
          expect(orderingKey).to.eq('record-key');
        }
      });

      it('should send a request with its attributes and receive the reply', () => {
        return request(server)
          .post('/send')
          .send([1, 2, 3, 4, 5])
          .expect(200, { sum: 15, tenant: 'acme' });
      });
    });
  }

  it('should create the subscription with message ordering enabled', async () => {
    const pubsub = new PubSub(CLIENT_CONFIG);
    try {
      const [metadata] = await pubsub
        .subscription('record_test_subscription')
        .getMetadata();
      expect(metadata.enableMessageOrdering).to.be.true;
    } finally {
      await pubsub.close();
    }
  });
});
