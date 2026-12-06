import * as sinon from 'sinon';
import { ALREADY_EXISTS } from './gc-pubsub.constants';
import {
  closePubSub,
  closeSubscription,
  createIfNotExists,
  createSubscription,
  deleteResource,
  ensureResource,
  flushTopic,
} from './gc-pubsub.utils';

describe('gc-pubsub.utils', () => {
  describe('createIfNotExists', () => {
    it('should ignore an ALREADY_EXISTS error', async () => {
      const create = sinon.stub().rejects({ code: ALREADY_EXISTS });

      await createIfNotExists(create);

      expect(create.calledOnce).to.be.true;
    });

    it('should throw any other error', async () => {
      const error = Object.assign(new Error('denied'), { code: 7 });

      let result: unknown;
      try {
        await createIfNotExists(() => Promise.reject(error));
      } catch (err) {
        result = err;
      }

      expect(result).to.eq(error);
    });
  });

  describe('createSubscription', () => {
    const pubsub = () => ({ createSubscription: sinon.stub().resolves() });
    const subscription = () => ({ create: sinon.stub().resolves() });

    it('should create it through PubSub.createSubscription with its options', async () => {
      const client = pubsub();
      const sub = subscription();

      await createSubscription(client as any, sub as any, 'topic', 'sub', {
        filter: 'attributes.x = "1"',
      });

      expect(
        client.createSubscription.calledOnceWith('topic', 'sub', {
          filter: 'attributes.x = "1"',
        }),
      ).to.be.true;
      expect(sub.create.called).to.be.false;
    });

    it('should create it through Subscription.create without options', async () => {
      const client = pubsub();
      const sub = subscription();

      await createSubscription(client as any, sub as any, 'topic', 'sub', {});

      expect(sub.create.calledOnce).to.be.true;
      expect(client.createSubscription.called).to.be.false;
    });
  });

  describe('ensureResource', () => {
    const resource = (exists: boolean) => ({
      exists: sinon.stub().resolves([exists]),
    });

    it('should create it, without checking, when init is true', async () => {
      const res = resource(false);
      const create = sinon.stub().resolves();

      const result = await ensureResource(res, create, {
        init: true,
        checkExistence: true,
      });

      expect(result).to.be.true;
      expect(create.calledOnce).to.be.true;
      expect(res.exists.called).to.be.false;
    });

    for (const exists of [true, false]) {
      it(`should resolve to ${exists} when it is checked and ${exists ? 'exists' : 'does not exist'}`, async () => {
        const create = sinon.stub().resolves();

        const result = await ensureResource(resource(exists), create, {
          init: false,
          checkExistence: true,
        });

        expect(result).to.eq(exists);
        expect(create.called).to.be.false;
      });
    }

    it('should neither create nor check it when both are false', async () => {
      const res = resource(false);
      const create = sinon.stub().resolves();

      const result = await ensureResource(res, create, {
        init: false,
        checkExistence: false,
      });

      expect(result).to.be.true;
      expect(create.called).to.be.false;
      expect(res.exists.called).to.be.false;
    });
  });

  describe('deleteResource', () => {
    const logger = () => ({ error: sinon.stub() });

    it('should delete the resource', async () => {
      const resource = { name: 'r', delete: sinon.stub().resolves() };

      await deleteResource(resource as any, logger());

      expect(resource.delete.calledOnce).to.be.true;
    });

    it('should ignore a NOT_FOUND error', async () => {
      const log = logger();
      const resource = { name: 'r', delete: sinon.stub().rejects({ code: 5 }) };

      await deleteResource(resource as any, log);

      expect(log.error.called).to.be.false;
    });

    it('should log another error instead of throwing it', async () => {
      const log = logger();
      const resource = {
        name: 'projects/p/topics/r',
        delete: sinon.stub().rejects(new Error('PERMISSION_DENIED')),
      };

      await deleteResource(resource as any, log);

      expect(
        log.error.calledWithMatch(
          'Could not delete projects/p/topics/r: PERMISSION_DENIED',
        ),
      ).to.be.true;
    });
  });

  describe('closing', () => {
    const failing = (method: string, name?: string) => ({
      name,
      [method]: sinon
        .stub()
        .callsFake((callback) => callback(new Error('unavailable'))),
    });

    const cases = [
      {
        title: 'closeSubscription',
        run: (logger: any) =>
          closeSubscription(
            failing('close', 'projects/p/subscriptions/s') as any,
            logger,
          ),
        logged:
          'Could not close subscription projects/p/subscriptions/s: unavailable',
      },
      {
        title: 'closePubSub',
        run: (logger: any) => closePubSub(failing('close') as any, logger),
        logged: 'Could not close the PubSub client: unavailable',
      },
      {
        title: 'flushTopic',
        run: (logger: any) =>
          flushTopic(failing('flush', 'projects/p/topics/t') as any, logger),
        logged: 'Could not flush topic projects/p/topics/t: unavailable',
      },
    ];

    for (const { title, run, logged } of cases) {
      it(`${title} should log an error and still resolve`, async () => {
        const logger = { error: sinon.spy() };

        await run(logger);

        expect(logger.error.calledOnce).to.be.true;
        expect(logger.error.getCall(0).args[0]).to.eq(logged);
      });
    }

    it('should log nothing when closing succeeds', async () => {
      const logger = { error: sinon.spy() };
      const subscription = {
        close: sinon.stub().callsFake((callback) => callback()),
      };

      await closeSubscription(subscription as any, logger);

      expect(subscription.close.calledOnce).to.be.true;
      expect(logger.error.called).to.be.false;
    });
  });
});
