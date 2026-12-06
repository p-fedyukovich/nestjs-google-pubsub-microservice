import * as sinon from 'sinon';
import { GCPubSubServer } from './gc-pubsub.server';
// Nest's own constant, so the spec fails if the server's copy of the text
// drifts from it. An internal path, but the library itself doesn't use it
import { NO_MESSAGE_HANDLER } from '@nestjs/microservices/constants';
import { BaseRpcContext } from '@nestjs/microservices';
import { ALREADY_EXISTS } from './gc-pubsub.constants';
import { GCPubSubOptions } from './gc-pubsub.interface';
import { Message } from '@google-cloud/pubsub';
import { Logger } from '@nestjs/common';
import { from } from 'rxjs';

describe('GCPubSubServer', () => {
  let server: GCPubSubServer;
  let pubsub: any;
  let topicMock: any;
  let subscriptionMock: any;
  let createClient: sinon.SinonStub;
  let sandbox: sinon.SinonSandbox;
  const objectToMap = (obj: any) =>
    new Map(Object.keys(obj).map((key) => [key, obj[key]]) as any);

  const createMockMessage = (
    data: any,
    attributes: any = { replyTo: 'replyTo' },
  ): Message => ({
    ackId: 'id',
    // @ts-expect-error - Mock message for testing
    publishTime: new Date(),
    attributes,
    id: 'id',
    received: 0,
    deliveryAttempt: 1,
    ack: () => {},
    modAck: () => {},
    nack: () => {},
    data: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)),
  });

  // Makes the next publishes of topicMock wait until resolve() is called
  const pendingPublish = () => {
    let resolve: () => void;
    const promise = new Promise<void>((done) => (resolve = done));
    topicMock.publishMessage.returns(promise);
    return { resolve: () => resolve() };
  };

  const simulateMessageEvent = async (
    server: GCPubSubServer,
    message: Message,
  ) => {
    const onCall = subscriptionMock.on
      .getCalls()
      .find((call: sinon.SinonSpyCall) => call.args[0] === 'message');

    expect(onCall, 'No message handler registered').to.exist;
    const messageHandler = onCall.args[1];
    await messageHandler(message);
  };

  afterEach(() => {
    sandbox.restore();
  });

  describe('constructor', () => {
    describe('when the scopedEnvKey is defined', () => {
      it('should set the scopedEnvKey on topics and subscriptions', () => {
        const scopedEnvKey = 'my-key';

        server = getInstance({ scopedEnvKey } as GCPubSubOptions);

        expect(server['topicName']).to.eq(`${scopedEnvKey}default_topic`);
        expect(server['subscriptionName']).to.eq(
          `${scopedEnvKey}default_subscription`,
        );
      });

      it('should use full resource names as they are', () => {
        server = getInstance({
          scopedEnvKey: 'my-key',
          topic: 'projects/other/topics/orders',
          subscription: 'projects/mine/subscriptions/orders-service',
        });

        expect(server['topicName']).to.eq('projects/other/topics/orders');
        expect(server['subscriptionName']).to.eq(
          'projects/mine/subscriptions/orders-service',
        );
      });
    });
  });

  describe('listen', () => {
    describe('when is check existence is true', () => {
      beforeEach(async () => {
        server = getInstance({});

        await server.listen(() => {});
      });

      it('should call "createClient"', () => {
        expect(createClient.called).to.be.true;
      });

      it('should call "client.topic" once', async () => {
        expect(pubsub.topic.called).to.be.true;
      });

      it('should call "topic.create" once', async () => {
        expect(topicMock.create.called).to.be.true;
      });

      it('should call "topic.subscription" once', async () => {
        expect(topicMock.subscription.called).to.be.true;
      });

      it('should call "subscription.create" once', async () => {
        expect(subscriptionMock.create.called).to.be.true;
      });

      it('should listen to message, error and close', async () => {
        expect(
          subscriptionMock.on
            .getCalls()
            .map((call: sinon.SinonSpyCall) => call.args[0]),
        ).to.eql(['message', 'error', 'close']);
      });
    });

    describe('when is check existence is false', () => {
      beforeEach(async () => {
        server = getInstance({
          init: false,
          checkExistence: false,
        });

        await server.listen(() => {});
      });

      it('should call "createClient"', () => {
        expect(createClient.called).to.be.true;
      });

      it('should call "client.topic" once', async () => {
        expect(pubsub.topic.called).to.be.true;
      });

      it('should not call "topic.exists" once', async () => {
        expect(topicMock.exists.called).to.be.false;
      });

      it('should call "topic.subscription" once', async () => {
        expect(topicMock.subscription.called).to.be.true;
      });

      it('should not call "subscription.exists" once', async () => {
        expect(subscriptionMock.exists.called).to.be.false;
      });

      it('should listen to message, error and close', async () => {
        expect(
          subscriptionMock.on
            .getCalls()
            .map((call: sinon.SinonSpyCall) => call.args[0]),
        ).to.eql(['message', 'error', 'close']);
      });
    });

    describe('when topicInit and topicCheckExistence are false', () => {
      beforeEach(async () => {
        server = getInstance({
          topicInit: false,
          topicCheckExistence: false,
        });

        await server.listen(() => {});
      });

      it('should neither create nor check the topic', () => {
        expect(topicMock.create.called).to.be.false;
        expect(topicMock.exists.called).to.be.false;
      });

      it('should still create the subscription', () => {
        expect(subscriptionMock.create.called).to.be.true;
      });
    });

    describe('when topicInit is false', () => {
      beforeEach(async () => {
        server = getInstance({ topicInit: false });
      });

      it('should check the topic exists and create the subscription', async () => {
        await server.listen(() => {});

        expect(topicMock.create.called).to.be.false;
        expect(topicMock.exists.called).to.be.true;
        expect(subscriptionMock.create.called).to.be.true;
      });

      it('should fail without creating the subscription when the topic does not exist', async () => {
        topicMock.exists.resolves([false]);

        let error: Error | undefined;
        try {
          await server.listen(() => {});
        } catch (err) {
          error = err as Error;
        }

        expect(error?.message).to.contain('topic default_topic does not exist');
        expect(subscriptionMock.create.called).to.be.false;
      });
    });

    describe('when it fails', () => {
      const listen = async () => {
        try {
          await server.listen(() => {});
        } catch (err) {
          return err as Error;
        }
        return undefined;
      };

      beforeEach(() => {
        server = getInstance({});
        subscriptionMock.create.rejects(
          Object.assign(new Error('denied'), { code: 7 }),
        );
      });

      it('should close the PubSub client it created and throw', async () => {
        const error = await listen();

        expect(error?.message).to.eq('denied');
        expect(pubsub.close.calledOnce).to.be.true;
        expect(() => server.unwrap()).to.throw('Client is not initialized.');
      });

      it('should keep the listeners queued with on() for the next listen()', async () => {
        const listener = () => {};
        server.on('error', listener);

        await listen();
        subscriptionMock.create.resolves();
        await server.listen(() => {});

        expect(subscriptionMock.on.calledWith('error', listener)).to.be.true;
      });
    });

    describe('when it is listening already', () => {
      it('should release the previous client and subscription first', async () => {
        server = getInstance({});
        await server.listen(() => {});

        await server.listen(() => {});

        expect(subscriptionMock.close.calledOnce).to.be.true;
        expect(pubsub.close.calledOnce).to.be.true;
        expect(createClient.calledTwice).to.be.true;
        expect(server.unwrap()).to.eq(pubsub);
      });
    });

    describe('when init is false and topicInit is true', () => {
      beforeEach(async () => {
        server = getInstance({ init: false, topicInit: true });
        await server.listen(() => {});
      });

      it('should create the topic and only check the subscription', () => {
        expect(topicMock.create.called).to.be.true;
        expect(subscriptionMock.create.called).to.be.false;
        expect(subscriptionMock.exists.called).to.be.true;
      });
    });

    describe('when subscriptionFilter is provided', () => {
      const filter = 'attributes.type = "order"';

      beforeEach(async () => {
        server = getInstance({ subscriptionFilter: filter });
        await server.listen(() => {});
      });

      it('should call "pubsub.createSubscription" with the filter', () => {
        expect(pubsub.createSubscription.called).to.be.true;
        const args = pubsub.createSubscription.getCall(0).args;
        expect(args[2]).to.deep.include({ filter });
      });

      it('should not call "subscription.create"', () => {
        expect(subscriptionMock.create.called).to.be.false;
      });
    });

    describe('when enableMessageOrdering is true', () => {
      beforeEach(async () => {
        server = getInstance({ enableMessageOrdering: true });
        await server.listen(() => {});
      });

      it('should call "pubsub.createSubscription" with message ordering enabled', () => {
        expect(pubsub.createSubscription.called).to.be.true;
        const args = pubsub.createSubscription.getCall(0).args;
        expect(args[2]).to.eql({ enableMessageOrdering: true });
      });

      it('should not call "subscription.create"', () => {
        expect(subscriptionMock.create.called).to.be.false;
      });
    });

    describe('when subscriptionFilter and enableMessageOrdering are provided', () => {
      const filter = 'attributes.type = "order"';

      beforeEach(async () => {
        server = getInstance({
          subscriptionFilter: filter,
          enableMessageOrdering: true,
        });
        await server.listen(() => {});
      });

      it('should call "pubsub.createSubscription" with both options', () => {
        const args = pubsub.createSubscription.getCall(0).args;
        expect(args[2]).to.eql({ filter, enableMessageOrdering: true });
      });
    });

    describe('when subscriptionOptions are provided', () => {
      const subscriptionOptions = {
        ackDeadlineSeconds: 30,
        deadLetterPolicy: {
          deadLetterTopic: 'projects/project/topics/dead_letter',
          maxDeliveryAttempts: 5,
        },
        retryPolicy: {
          minimumBackoff: { seconds: 10 },
          maximumBackoff: { seconds: 600 },
        },
      };

      beforeEach(async () => {
        server = getInstance({ subscriptionOptions });
        await server.listen(() => {});
      });

      it('should call "pubsub.createSubscription" with the options', () => {
        expect(pubsub.createSubscription.called).to.be.true;
        const args = pubsub.createSubscription.getCall(0).args;
        expect(args[2]).to.eql(subscriptionOptions);
      });

      it('should not call "subscription.create"', () => {
        expect(subscriptionMock.create.called).to.be.false;
      });
    });

    describe('when subscriptionOptions are provided with subscriptionFilter and enableMessageOrdering', () => {
      const filter = 'attributes.type = "order"';

      beforeEach(async () => {
        server = getInstance({
          subscriptionOptions: {
            ackDeadlineSeconds: 30,
            filter: 'attributes.type = "other"',
          },
          subscriptionFilter: filter,
          enableMessageOrdering: true,
        });
        await server.listen(() => {});
      });

      it('should merge them, with subscriptionFilter taking precedence', () => {
        const args = pubsub.createSubscription.getCall(0).args;
        expect(args[2]).to.eql({
          ackDeadlineSeconds: 30,
          filter,
          enableMessageOrdering: true,
        });
      });
    });

    describe('when subscriptionOptions are provided and init is false', () => {
      beforeEach(async () => {
        server = getInstance({
          init: false,
          subscriptionOptions: { ackDeadlineSeconds: 30 },
        });
        await server.listen(() => {});
      });

      it('should not create the subscription', () => {
        expect(pubsub.createSubscription.called).to.be.false;
        expect(subscriptionMock.create.called).to.be.false;
      });
    });

    describe('when subscriptionFilter is not provided', () => {
      beforeEach(async () => {
        server = getInstance({});
        await server.listen(() => {});
      });

      it('should call "subscription.create" without filter', () => {
        expect(subscriptionMock.create.called).to.be.true;
      });

      it('should not call "pubsub.createSubscription"', () => {
        expect(pubsub.createSubscription.called).to.be.false;
      });
    });
  });

  describe('close', () => {
    beforeEach(async () => {
      server = getInstance({});
      await server.listen(() => {});
      await server.close();
    });

    it('should call "subscription.close"', function () {
      expect(subscriptionMock.close.called).to.be.true;
    });

    it('should close() pubsub', () => {
      expect(pubsub.close.called).to.be.true;
    });

    it('should no longer hand out the closed client', () => {
      expect(() => server.unwrap()).to.throw('Client is not initialized.');
    });

    it('should attach a listener added after close() on the next listen()', async () => {
      const listener = () => {};
      const isAttached = () =>
        subscriptionMock.on.calledWith('error', listener) as boolean;

      server.on('error', listener);
      expect(isAttached()).to.be.false;

      await server.listen(() => {});
      expect(isAttached()).to.be.true;
    });

    it('should fail a reply sent after close() with a clear error', async () => {
      let error: Error | undefined;
      try {
        await server.sendMessage({}, 'replyTo', '1');
      } catch (err) {
        error = err as Error;
      }

      expect(error?.message).to.eq(
        "Reply to 'replyTo' not sent: the server is closed",
      );
    });

    it('should flush the topic instances that are publishing replies', async () => {
      server = getInstance({});
      await server.listen(() => {});
      const published = pendingPublish();
      const reply = server.sendMessage({}, 'replyTo', '1');
      // A topic created after the reply holds none of its batches
      const otherTopic = { flush: sandbox.stub().callsFake((cb) => cb()) };
      pubsub.topic.returns(otherTopic);
      await server.close();
      expect(topicMock.flush.calledOnce).to.be.true;
      expect(otherTopic.flush.called).to.be.false;
      published.resolve();
      await reply;
    });

    it('should not flush a topic whose replies are published', async () => {
      server = getInstance({});
      await server.listen(() => {});
      await server.sendMessage({}, 'replyTo', '1');
      await server.close();
      expect(topicMock.flush.called).to.be.false;
    });

    it('should log a subscription that fails to close and still release the rest', async () => {
      server = getInstance({});
      await server.listen(() => {});
      const published = pendingPublish();
      const reply = server.sendMessage({}, 'replyTo', '1');
      subscriptionMock.close.callsFake((callback: (err: Error) => void) =>
        callback(new Error('unavailable')),
      );

      await server.close();

      expect(
        (server['logger'].error as sinon.SinonStub).calledWithMatch(
          /^Could not close subscription .*: unavailable$/,
        ),
      ).to.be.true;
      expect(topicMock.flush.calledOnce).to.be.true;
      expect(pubsub.close.calledOnce).to.be.true;
      published.resolve();
      await reply;
    });

    describe('with a message being handled', () => {
      const event = { pattern: 'slow', data: 1 };
      let release: () => void;
      let handler: sinon.SinonStub;

      beforeEach(async () => {
        server = getInstance({ noAck: true, gracePeriod: 1000 });
        await server.listen(() => {});
        handler = sinon.stub().callsFake(
          () =>
            new Promise<void>((resolve) => {
              release = resolve;
            }),
        );
        (server as any).messageHandlers = objectToMap({
          [event.pattern]: handler,
        });
      });

      it('should ack it before closing the subscription', async () => {
        const message = createMockMessage(event);
        const ackSpy = sinon.spy(message, 'ack');
        const nackSpy = sinon.spy(message, 'nack');
        const handling = simulateMessageEvent(server, message);

        const closing = server.close();
        await new Promise((resolve) => setImmediate(resolve));
        expect(subscriptionMock.close.called).to.be.false;

        release();
        await Promise.all([handling, closing]);

        expect(ackSpy.calledOnce).to.be.true;
        expect(nackSpy.called).to.be.false;
        sinon.assert.callOrder(ackSpy, subscriptionMock.close);
      });

      it('should not dispatch a message received while closing', async () => {
        const handling = simulateMessageEvent(server, createMockMessage(event));
        const closing = server.close();

        const late = createMockMessage(event);
        const ackSpy = sinon.spy(late, 'ack');
        const nackSpy = sinon.spy(late, 'nack');
        await simulateMessageEvent(server, late);

        expect(handler.calledOnce).to.be.true;
        expect(ackSpy.called).to.be.false;
        expect(nackSpy.called).to.be.false;

        release();
        await Promise.all([handling, closing]);
      });

      it('should close after gracePeriod when a handler never settles', async () => {
        server = getInstance({ noAck: true, gracePeriod: 50 });
        await server.listen(() => {});
        (server as any).messageHandlers = objectToMap({
          [event.pattern]: () => new Promise(() => {}),
        });

        void simulateMessageEvent(server, createMockMessage(event));
        const started = Date.now();
        await server.close();

        expect(Date.now() - started).to.be.lessThan(1000);
        expect(subscriptionMock.close.called).to.be.true;
        expect(pubsub.close.called).to.be.true;
      });
    });
  });

  describe('handleMessage', () => {
    const msg = {
      pattern: 'test',
      data: 'tests',
      id: '3',
    };

    beforeEach(async () => {
      server = getInstance({});
      await server.listen(() => {});
    });

    it('should send NO_MESSAGE_HANDLER error if key does not exists in handlers object', async () => {
      await server.handleMessage({
        ackId: 'id',
        // @ts-expect-error publishTime is a PreciseDate; a plain Date is enough here
        publishTime: new Date(),
        attributes: {
          replyTo: 'replyTo',
        },
        id: 'id',
        received: 0,
        deliveryAttempt: 1,
        ack: () => {},
        modAck: () => {},
        nack: () => {},
        data: Buffer.from(JSON.stringify(msg)),
      });

      expect(
        topicMock.publishMessage.calledWith({
          json: {
            id: msg.id,
            status: 'error',
            err: NO_MESSAGE_HANDLER,
          },
          attributes: {
            id: msg.id,
            stream: sinon.match.string,
            seq: '0',
          },
        }),
      ).to.be.true;
    });

    describe('when the handler returns a stream', () => {
      const replies = (): Array<{
        json: any;
        attributes: Record<string, string>;
      }> =>
        topicMock.publishMessage
          .getCalls()
          .map((call: sinon.SinonSpyCall) => call.args[0]);

      const handle = async () => {
        await server.handleMessage(createMockMessage(msg));
        // Nest publishes the replies of a stream from the next tick on
        await new Promise((resolve) => setTimeout(resolve, 10));
      };

      beforeEach(() => {
        (server as any).messageHandlers = objectToMap({
          [msg.pattern]: async () => from([1, 2, 3]),
        });
      });

      it('should number its replies in the order they are published', async () => {
        await handle();

        const [{ stream }] = replies().map(({ attributes }) => attributes);
        expect(stream).to.be.a('string').that.is.not.empty;
        expect(
          replies().map(({ json, attributes }) => [
            json.response,
            json.isDisposed,
            attributes,
          ]),
        ).to.eql([
          [1, undefined, { id: msg.id, stream, seq: '0' }],
          [2, undefined, { id: msg.id, stream, seq: '1' }],
          [3, true, { id: msg.id, stream, seq: '2' }],
        ]);
      });

      it('should number the replies to each request apart', async () => {
        await handle();
        await handle();

        const attributes = replies().map(({ attributes }) => attributes);
        expect(attributes.map(({ seq }) => seq)).to.eql([
          '0',
          '1',
          '2',
          '0',
          '1',
          '2',
        ]);
        expect(attributes[3].stream).not.to.eq(attributes[0].stream);
      });

      it('should give the position of a reply that fails to publish to the next one', async () => {
        topicMock.publishMessage
          .onSecondCall()
          .rejects(new Error('publish failed'));

        await handle();

        expect(
          replies().map(({ json, attributes }) => [
            json.response,
            attributes.seq,
          ]),
        ).to.eql([
          [1, '0'],
          [2, '1'],
          [3, '1'],
        ]);
      });
    });

    it('should call handler if exists in handlers object', async () => {
      const handler = sinon.spy();
      (server as any).messageHandlers = objectToMap({
        [msg.pattern]: handler as any,
      });
      await server.handleMessage({
        ackId: 'id',
        // @ts-expect-error publishTime is a PreciseDate; a plain Date is enough here
        publishTime: new Date(),
        attributes: { replyTo: 'replyTo' },
        id: 'id',
        received: 0,
        deliveryAttempt: 1,
        ack: () => {},
        modAck: () => {},
        nack: () => {},
        data: Buffer.from(JSON.stringify(msg)),
      });
      expect(handler.calledOnce).to.be.true;
    });

    it('should not call handler when the request has no replyTo attribute', async () => {
      const handler = sinon.spy();
      (server as any).messageHandlers = objectToMap({
        [msg.pattern]: handler as any,
      });
      await server.handleMessage(createMockMessage(msg, {}));
      expect(handler.called).to.be.false;
      expect(server['replyTopics'].size).to.eq(0);
    });

    it('should not throw when the pattern cannot be serialized', async () => {
      let pattern: any = [];
      for (let i = 0; i < 100000; i++) {
        pattern = [pattern];
      }
      (server as any).deserializer = {
        deserialize: () => ({ pattern, data: 1 }),
      };
      await server.handleMessage(
        createMockMessage({ pattern: 'x', data: 1 }, {}),
      );
    });

    it('should return undefined when data is not in JSON format', async () => {
      const result = await server.handleMessage({
        ackId: 'id',
        // @ts-expect-error publishTime is a PreciseDate; a plain Date is enough here
        publishTime: new Date(),
        attributes: {},
        id: 'id',
        received: 0,
        deliveryAttempt: 1,
        ack: () => {},
        modAck: () => {},
        nack: () => {},
        data: Buffer.from('text'),
      });
      expect(result).to.be.undefined;
    });
  });

  describe('timeout', () => {
    const request = { pattern: 'test', data: 'tests', id: '3' };
    let handler: sinon.SinonStub;
    let warn: sinon.SinonStub;

    // A message Pub/Sub received `age` milliseconds ago
    const createAgedMessage = (
      body: any,
      age: number,
      attributes: Record<string, string>,
    ) => {
      const message = createMockMessage(body, attributes);
      // @ts-expect-error publishTime is a PreciseDate; a plain Date is enough here
      message.publishTime = new Date(Date.now() - age);
      return message;
    };

    const start = async (options: GCPubSubOptions = {}) => {
      server = getInstance(options);
      warn = sinon.stub(server['logger'], 'warn');
      handler = sinon.stub().resolves(1);
      server.addHandler(request.pattern, handler, false);
      server.addHandler('event', handler, true);
      await server.listen(() => {});
    };

    it('should drop an expired request without running its handler or replying', async () => {
      await start();
      const message = createAgedMessage(request, 1000, {
        replyTo: 'replyTo',
        timeout: '500',
      });
      const ack = sinon.spy(message, 'ack');

      await simulateMessageEvent(server, message);

      expect(handler.called).to.be.false;
      expect(topicMock.publishMessage.called).to.be.false;
      expect(warn.calledOnce).to.be.true;
      expect(ack.calledOnce).to.be.true;
    });

    it('should drop an expired event sent with attributes', async () => {
      await start();
      const message = createAgedMessage(1, 1000, {
        pattern: 'event',
        timeout: '500',
      });

      await server.handleMessage(message);

      expect(handler.called).to.be.false;
    });

    it('should handle a request that has not expired', async () => {
      await start();
      const message = createAgedMessage(request, 100, {
        replyTo: 'replyTo',
        timeout: '500',
      });

      await server.handleMessage(message);

      expect(handler.calledOnce).to.be.true;
      expect(warn.called).to.be.false;
    });

    for (const timeout of ['', '0', '-1', 'abc']) {
      it(`should ignore a timeout attribute of ${JSON.stringify(timeout)}`, async () => {
        await start();
        const message = createAgedMessage(request, 1000, {
          replyTo: 'replyTo',
          timeout,
        });

        await server.handleMessage(message);

        expect(handler.calledOnce).to.be.true;
      });
    }

    it('should ack an expired message when noAck is false', async () => {
      await start({ noAck: false });
      const message = createAgedMessage(request, 1000, {
        replyTo: 'replyTo',
        timeout: '500',
      });
      const ack = sinon.spy(message, 'ack');

      await simulateMessageEvent(server, message);

      expect(handler.called).to.be.false;
      expect(ack.calledOnce).to.be.true;
    });

    it('should drop an expired message before getPattern routes it', async () => {
      const getPattern = sinon.stub().returns('event');
      await start({ getPattern });
      const message = createAgedMessage({ any: 1 }, 1000, { timeout: '500' });

      await server.handleMessage(message);

      expect(getPattern.called).to.be.false;
      expect(handler.called).to.be.false;
    });
  });

  describe('getPattern', () => {
    let getPattern: sinon.SinonStub;
    let handler: sinon.SinonStub;
    let error: sinon.SinonStub;

    const handledWith = () => {
      expect(handler.calledOnce).to.be.true;
      const [data, context] = handler.getCall(0).args;
      return { data, context };
    };

    beforeEach(async () => {
      getPattern = sinon
        .stub()
        .callsFake((message: Message) => message.attributes.eventType);
      server = getInstance({ getPattern });
      error = server['logger'].error as sinon.SinonStub;
      handler = sinon.stub().resolves();
      server.addHandler('OBJECT_FINALIZE', handler, true);
      await server.listen(() => {});
    });

    it('should route a message with no pattern by it, with its whole body as the data', async () => {
      const body = { bucket: 'b', name: 'n', id: 'b/n/1' };
      const message = createMockMessage(body, { eventType: 'OBJECT_FINALIZE' });

      await server.handleMessage(message);

      expect(getPattern.calledOnceWith(message)).to.be.true;
      const { data, context } = handledWith();
      expect(data).to.eql(body);
      expect(context.getMessage()).to.eq(message);
      expect(context.getPattern()).to.eq('OBJECT_FINALIZE');
    });

    it('should handle a body with data and id fields as an event, not as a request', async () => {
      const cloudEvent = {
        specversion: '1.0',
        id: 'event-1',
        type: 'OBJECT_FINALIZE',
        data: { name: 'n' },
      };

      await server.handleMessage(
        createMockMessage(cloudEvent, { eventType: 'OBJECT_FINALIZE' }),
      );

      expect(handledWith().data).to.eql(cloudEvent);
      expect(topicMock.publishMessage.called).to.be.false;
    });

    it('should pass a body that is not JSON as a Buffer', async () => {
      await server.handleMessage(
        createMockMessage('not json', { eventType: 'OBJECT_FINALIZE' }),
      );

      const { data } = handledWith();
      expect(Buffer.isBuffer(data)).to.be.true;
      expect(data.toString()).to.eq('not json');
      expect(error.called).to.be.false;
    });

    it('should pass an empty body as an empty Buffer', async () => {
      await server.handleMessage(
        createMockMessage('', { eventType: 'OBJECT_FINALIZE' }),
      );

      const { data } = handledWith();
      expect(Buffer.isBuffer(data)).to.be.true;
      expect(data.length).to.eq(0);
    });

    it('should accept an object pattern', async () => {
      const objectHandler = sinon.stub().resolves();
      server.addHandler({ type: 'storage' }, objectHandler, true);
      getPattern.returns({ type: 'storage' });

      await server.handleMessage(createMockMessage({ name: 'n' }, {}));

      expect(objectHandler.calledOnce).to.be.true;
      expect(objectHandler.getCall(0).args[0]).to.eql({ name: 'n' });
    });

    it('should not be called for a packet with a pattern in its body', async () => {
      await server.handleMessage(
        createMockMessage({ pattern: 'OBJECT_FINALIZE', data: 42 }, {}),
      );

      expect(getPattern.called).to.be.false;
      expect(handledWith().data).to.eq(42);
    });

    it('should not be called for a message with a pattern attribute', async () => {
      await server.handleMessage(
        createMockMessage(42, { pattern: 'OBJECT_FINALIZE' }),
      );

      expect(getPattern.called).to.be.false;
      expect(handledWith().data).to.eq(42);
    });

    it('should leave a message unrouted when it returns undefined', async () => {
      await server.handleMessage(createMockMessage('not json', {}));

      expect(getPattern.calledOnce).to.be.true;
      expect(handler.called).to.be.false;
      expect(error.calledWithMatch(/Unsupported JSON message data format/)).to
        .be.true;
    });

    it('should drop the message and log when it throws', async () => {
      getPattern.throws(new Error('bad resolver'));

      await server.handleMessage(createMockMessage({ name: 'n' }, {}));

      expect(handler.called).to.be.false;
      expect(error.calledWithMatch(/getPattern failed for message 'id'/)).to.be
        .true;
    });
  });

  describe('message acknowledgment behavior', () => {
    const msg = {
      pattern: 'test',
      data: 'tests',
      id: '3',
    };

    it('should auto acknowledge message when noAck is true and message handling succeeded', async () => {
      server = getInstance({ noAck: true });
      await server.listen(() => {});

      const message = createMockMessage(msg);
      const ackSpy = sinon.spy(message, 'ack');

      await simulateMessageEvent(server, message);

      expect(ackSpy.calledOnce).to.be.true;
    });

    it('should auto negative acknowledge an event when noAck is true and its handler failed', async () => {
      server = getInstance({ noAck: true });
      await server.listen(() => {});

      const message = createMockMessage({
        pattern: msg.pattern,
        data: msg.data,
      });
      const nackSpy = sinon.spy(message, 'nack');

      (server as any).messageHandlers = objectToMap({
        [msg.pattern]: sinon.stub().rejects(new Error('Handler failed')),
      });

      await simulateMessageEvent(server, message);

      expect(nackSpy.calledOnce).to.be.true;
    });

    it('should acknowledge a request when noAck is true and its handler failed, as the error has been replied', async () => {
      server = getInstance({ noAck: true });
      await server.listen(() => {});

      const message = createMockMessage(msg);
      const ackSpy = sinon.spy(message, 'ack');
      const nackSpy = sinon.spy(message, 'nack');

      (server as any).messageHandlers = objectToMap({
        [msg.pattern]: sinon.stub().rejects(new Error('Handler failed')),
      });

      await simulateMessageEvent(server, message);

      expect(ackSpy.calledOnce).to.be.true;
      expect(nackSpy.called).to.be.false;
    });

    it('should answer the requester with an error when the handler rejects', async () => {
      server = getInstance({ noAck: true });
      await server.listen(() => {});

      (server as any).messageHandlers = objectToMap({
        [msg.pattern]: sinon.stub().rejects(new Error('Handler failed')),
      });

      await simulateMessageEvent(server, createMockMessage(msg));
      await new Promise((resolve) => setImmediate(resolve));

      const reply = topicMock.publishMessage.lastCall?.args[0];
      expect(reply?.json).to.include({ id: msg.id, isDisposed: true });
      expect(reply?.json.err).to.include({ status: 'error' });
    });

    it('should not auto acknowledge message when noAck is false and message handling succeeded', async () => {
      server = getInstance({ noAck: false });
      await server.listen(() => {});

      const message = createMockMessage(msg);
      const ackSpy = sinon.spy(message, 'ack');

      await simulateMessageEvent(server, message);

      expect(ackSpy.called).to.be.false;
    });

    it('should not auto negative acknowledge message when noAck is false and message handling failed', async () => {
      server = getInstance({ noAck: false });
      await server.listen(() => {});

      const message = createMockMessage(msg);
      const nackSpy = sinon.spy(message, 'nack');

      (server as any).messageHandlers = objectToMap({
        [msg.pattern]: sinon.stub().rejects(new Error('Handler failed')),
      });

      await simulateMessageEvent(server, message);

      expect(nackSpy.called).to.be.false;
    });
  });

  describe('sendMessage', () => {
    beforeEach(async () => {
      server = getInstance({});
      await server.listen(() => {});
    });

    it('should publish message to indicated topic', async () => {
      const message = { test: true };
      const replyTo = 'test';
      const correlationId = '0';

      await server.sendMessage(message, replyTo, correlationId);
      expect(
        topicMock.publishMessage.calledWith({
          json: { ...message, id: correlationId },
          attributes: {
            id: correlationId,
          },
        }),
      ).to.be.true;
    });

    it('should send the position of the reply in the stream and seq attributes', async () => {
      await server.sendMessage({ response: 1 }, 'test', '0', {
        stream: 's',
        seq: 2,
      });
      expect(topicMock.publishMessage.lastCall.args[0].attributes).to.eql({
        id: '0',
        stream: 's',
        seq: '2',
      });
    });

    describe('when scopedEnvKey is defined', () => {
      beforeEach(async () => {
        server = getInstance({ scopedEnvKey: 'my-key' });
        await server.listen(() => {});
      });

      it('should set scopedEnvKey on replyTo', async () => {
        const message = { test: true };
        const replyTo = 'test';
        const correlationId = '0';

        await server.sendMessage(message, replyTo, correlationId);
        expect(pubsub.topic.lastCall.args[0]).to.eq('test');
      });
    });

    describe('the reply topics it keeps', () => {
      it('should drop a topic once its reply is published', async () => {
        await server.sendMessage({}, 'reply-a', '1');

        expect(server['replyTopics'].size).to.eq(0);
        expect(server['replyTopicPublishes'].size).to.eq(0);
      });

      it('should drop a topic whose reply failed to publish', async () => {
        topicMock.publishMessage.rejects(new Error('NOT_FOUND'));

        let error: Error | undefined;
        try {
          await server.sendMessage({}, 'reply-a', '1');
        } catch (err) {
          error = err as Error;
        }

        expect(error?.message).to.eq('NOT_FOUND');
        expect(server['replyTopics'].size).to.eq(0);
      });

      it('should share one topic instance between the replies being published to it', async () => {
        const published = pendingPublish();
        const first = server.sendMessage({}, 'reply-a', '1');
        const second = server.sendMessage({}, 'reply-a', '2');

        expect(pubsub.topic.withArgs('reply-a').callCount).to.eq(1);
        expect(server['replyTopicPublishes'].get('reply-a')).to.eq(2);

        published.resolve();
        await Promise.all([first, second]);
        expect(server['replyTopics'].size).to.eq(0);
      });

      it('should keep a topic while a reply to it is still being published', async () => {
        const published = pendingPublish();
        const pending = server.sendMessage({}, 'reply-a', '1');
        topicMock.publishMessage.resolves();
        await server.sendMessage({}, 'reply-a', '2');

        expect(server['replyTopics'].has('reply-a')).to.be.true;

        published.resolve();
        await pending;
        expect(server['replyTopics'].size).to.eq(0);
      });
    });
  });

  describe('handleEvent', () => {
    const channel = 'test';
    const data = 'test';

    beforeEach(async () => {
      server = getInstance({});
    });

    it('should call handler with expected arguments', () => {
      const handler = sandbox.spy();
      (server as any).messageHandlers = objectToMap({
        [channel]: handler,
      });

      server.handleEvent(
        channel,
        { pattern: '', data },
        new BaseRpcContext([]),
      );
      expect(handler.calledWith(data)).to.be.true;
    });
  });

  describe('createIfNotExists', () => {
    it('should throw error', async () => {
      const create = sandbox.stub().rejects({ code: 7 });
      try {
        await server['createIfNotExists'](create);
      } catch (error) {
        expect(error).to.include({ code: 7 });
      }
      expect(create.called).to.be.true;
    });
    it('should skip error', async () => {
      const create = sandbox.stub().rejects({ code: ALREADY_EXISTS });
      await server['createIfNotExists'](create);
      expect(create.called).to.be.true;
    });
  });

  describe('status', () => {
    const record = (target: GCPubSubServer) => {
      const values: string[] = [];
      target.status.subscribe((value) => values.push(value));
      return values;
    };
    const closeEvent = () =>
      subscriptionMock.on
        .getCalls()
        .find((call: sinon.SinonSpyCall) => call.args[0] === 'close')
        .args[1] as () => void;

    beforeEach(() => {
      server = getInstance({});
    });

    it('should be connected once listening, and disconnected after close()', async () => {
      const statuses = record(server);

      await server.listen(() => {});
      expect(statuses).to.eql(['connected']);

      await server.close();
      expect(statuses).to.eql(['connected', 'disconnected']);
    });

    it('should be disconnected when listen() fails', async () => {
      const statuses = record(server);
      subscriptionMock.create.rejects(new Error('denied'));

      await server.listen(() => {}).catch(() => undefined);

      expect(statuses).to.eql(['disconnected']);
    });

    it('should be disconnected, and log it, when Pub/Sub closes the subscription', async () => {
      const statuses = record(server);
      await server.listen(() => {});

      closeEvent()();

      expect(statuses).to.eql(['connected', 'disconnected']);
      expect(
        (server['logger'].error as sinon.SinonStub).calledWithMatch(
          /no longer receives messages/,
        ),
      ).to.be.true;
    });

    it('should not log the subscription that close() closes', async () => {
      await server.listen(() => {});
      subscriptionMock.close.callsFake((callback: () => void) => {
        closeEvent()();
        callback();
      });

      await server.close();

      expect(
        (server['logger'].error as sinon.SinonStub).calledWithMatch(
          /no longer receives messages/,
        ),
      ).to.be.false;
    });
  });

  describe('on', () => {
    const attached = (listener: () => void) =>
      subscriptionMock.on
        .getCalls()
        .filter(
          (call: sinon.SinonSpyCall) =>
            call.args[0] === 'error' && call.args[1] === listener,
        ).length as number;

    beforeEach(() => {
      server = getInstance({});
    });

    it('should attach a listener added before listen() once it listens', async () => {
      const listener = () => {};
      server.on('error', listener);
      expect(attached(listener)).to.eq(0);

      await server.listen(() => {});

      expect(attached(listener)).to.eq(1);
    });

    it('should attach a listener added before close() to the next subscription too', async () => {
      const listener = () => {};
      await server.listen(() => {});
      server.on('error', listener);
      expect(attached(listener)).to.eq(1);

      await server.close();
      await server.listen(() => {});

      expect(attached(listener)).to.eq(2);
    });

    it('should attach a listener added while listen() sets up the subscription once', async () => {
      let resolveCreate!: () => void;
      subscriptionMock.create.returns(
        new Promise<void>((resolve) => (resolveCreate = resolve)),
      );
      const listener = () => {};

      const listening = server.listen(() => {});
      await new Promise((resolve) => setImmediate(resolve));
      server.on('error', listener);
      resolveCreate();
      await listening;

      expect(attached(listener)).to.eq(1);
    });
  });

  function getInstance(options: GCPubSubOptions): GCPubSubServer {
    const server = new GCPubSubServer(options);

    sandbox = sinon.createSandbox();

    const logger = new Logger();
    sinon.stub(logger, 'error');

    server['logger'] = logger;

    subscriptionMock = {
      create: sandbox.stub().resolves(),
      close: sandbox.stub().callsFake((callback) => callback()),
      on: sandbox.stub().returnsThis(),
      exists: sandbox.stub().resolves([true]),
    };

    topicMock = {
      create: sandbox.stub().resolves(),
      exists: sandbox.stub().resolves([true]),
      flush: sandbox.stub().callsFake((callback) => callback()),
      publishMessage: sandbox.stub().resolves(),
      subscription: sandbox.stub().returns(subscriptionMock),
    };

    pubsub = {
      topic: sandbox.stub().returns(topicMock),
      close: sandbox.stub().callsFake((callback) => callback()),
      createSubscription: sandbox.stub().resolves([subscriptionMock]),
    };

    createClient = sandbox.stub(server, 'createClient').returns(pubsub);

    return server;
  }
});
