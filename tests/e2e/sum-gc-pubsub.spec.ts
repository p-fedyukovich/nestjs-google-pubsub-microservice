import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { GCPubSubServer } from '../../lib';
import { GCPubSubController } from '../src/gc-pubsub.controller';

describe('GC PubSub transport', () => {
  let server;
  let app: INestApplication;

  describe('useAttributes=false', () => {
    beforeEach(async () => {
      GCPubSubController.IS_NOTIFIED = false;
      GCPubSubController.USE_ATTRIBUTES = false;

      const module = await Test.createTestingModule({
        controllers: [GCPubSubController],
      }).compile();

      app = module.createNestApplication();
      server = app.getHttpAdapter().getInstance();

      app.connectMicroservice({
        strategy: new GCPubSubServer({
          client: {
            apiEndpoint: 'localhost:8681',
            projectId: 'microservice',
          },
        }),
      });
      await app.startAllMicroservices();
      await app.init();
    });

    it(`/POST`, () => {
      return request(server)
        .post('/?command=sum')
        .send([1, 2, 3, 4, 5])
        .expect(200, '15');
    });

    it(`/POST (Promise/async)`, () => {
      return request(server)
        .post('/?command=asyncSum')
        .send([1, 2, 3, 4, 5])
        .expect(200)
        .expect(200, '15');
    });

    it(`/POST (Observable stream)`, () => {
      return request(server)
        .post('/?command=streamSum')
        .send([1, 2, 3, 4, 5])
        .expect(200, '15');
    });

    it(`/POST (concurrent)`, () => {
      return request(server)
        .post('/concurrent')
        .send([
          Array.from({ length: 10 }, (v, k) => k + 1),
          Array.from({ length: 10 }, (v, k) => k + 11),
          Array.from({ length: 10 }, (v, k) => k + 21),
          Array.from({ length: 10 }, (v, k) => k + 31),
          Array.from({ length: 10 }, (v, k) => k + 41),
          Array.from({ length: 10 }, (v, k) => k + 51),
          Array.from({ length: 10 }, (v, k) => k + 61),
          Array.from({ length: 10 }, (v, k) => k + 71),
          Array.from({ length: 10 }, (v, k) => k + 81),
          Array.from({ length: 10 }, (v, k) => k + 91),
        ])
        .expect(200, 'true');
    });

    it(`/POST (streaming)`, () => {
      return request(server)
        .post('/stream')
        .send([1, 2, 3, 4, 5])
        .expect(200, '15');
    });

    it(`/POST (event notification)`, async () => {
      await request(server).post('/notify').send([1, 2, 3, 4, 5]);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      expect(GCPubSubController.IS_NOTIFIED).to.be.true;
    });

    afterEach(async () => {
      await app.close();
    });
  });

  describe('useAttributes=true', () => {
    beforeEach(async () => {
      GCPubSubController.IS_NOTIFIED = false;
      GCPubSubController.USE_ATTRIBUTES = true;

      const module = await Test.createTestingModule({
        controllers: [GCPubSubController],
      }).compile();

      app = module.createNestApplication();
      server = app.getHttpAdapter().getInstance();

      app.connectMicroservice({
        strategy: new GCPubSubServer({
          client: {
            apiEndpoint: 'localhost:8681',
            projectId: 'microservice',
          },
        }),
      });
      await app.startAllMicroservices();
      await app.init();
    });

    it(`/POST`, () => {
      return request(server)
        .post('/?command=sum')
        .send([1, 2, 3, 4, 5])
        .expect(200, '15');
    });

    it(`/POST (Promise/async)`, () => {
      return request(server)
        .post('/?command=asyncSum')
        .send([1, 2, 3, 4, 5])
        .expect(200)
        .expect(200, '15');
    });

    it(`/POST (Observable stream)`, () => {
      return request(server)
        .post('/?command=streamSum')
        .send([1, 2, 3, 4, 5])
        .expect(200, '15');
    });

    it(`/POST (concurrent)`, () => {
      return request(server)
        .post('/concurrent')
        .send([
          Array.from({ length: 10 }, (v, k) => k + 1),
          Array.from({ length: 10 }, (v, k) => k + 11),
          Array.from({ length: 10 }, (v, k) => k + 21),
          Array.from({ length: 10 }, (v, k) => k + 31),
          Array.from({ length: 10 }, (v, k) => k + 41),
          Array.from({ length: 10 }, (v, k) => k + 51),
          Array.from({ length: 10 }, (v, k) => k + 61),
          Array.from({ length: 10 }, (v, k) => k + 71),
          Array.from({ length: 10 }, (v, k) => k + 81),
          Array.from({ length: 10 }, (v, k) => k + 91),
        ])
        .expect(200, 'true');
    });

    it(`/POST (streaming)`, () => {
      return request(server)
        .post('/stream')
        .send([1, 2, 3, 4, 5])
        .expect(200, '15');
    });

    it(`/POST (event notification)`, async () => {
      await request(server).post('/notify').send([1, 2, 3, 4, 5]);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      expect(GCPubSubController.IS_NOTIFIED).to.be.true;
    });

    afterEach(async () => {
      await app.close();
    });
  });
});
