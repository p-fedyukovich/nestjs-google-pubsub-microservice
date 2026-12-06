import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { GCPubSubServer } from '../../lib';
import { GCPubSubNoAckController } from '../src/gc-pubsub-no-ack.controller';

describe('GC PubSub transport: client with noAck false', () => {
  let server;
  let app: INestApplication;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      controllers: [GCPubSubNoAckController],
    }).compile();

    app = module.createNestApplication();
    server = app.getHttpAdapter().getInstance();

    app.connectMicroservice({
      strategy: new GCPubSubServer({
        client: {
          apiEndpoint: 'localhost:8681',
          projectId: 'microservice',
        },
        topic: 'no_ack_test_topic',
        subscription: 'no_ack_test_subscription',
      }),
    });

    await app.startAllMicroservices();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('should keep receiving replies past its flow control limit', async () => {
    for (let i = 0; i < 5; i++) {
      await request(server).post('/send').expect(201, 'pong');
    }
  }, 30000);
});
