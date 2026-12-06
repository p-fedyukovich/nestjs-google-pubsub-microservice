import * as sinon from 'sinon';
import { lastValueFrom, TimeoutError } from 'rxjs';
import { ALREADY_EXISTS } from './gc-pubsub.constants';
import { GCPubSubClient } from './gc-pubsub.client';
import { GCPubSubOptions } from './gc-pubsub.interface';
import { GCPubSubRecord, GCPubSubRecordBuilder } from './gc-pubsub.record';

describe('GCPubSubClient', () => {
  let client: GCPubSubClient;
  let pubsub: any;
  let topicMock: any;
  let subscriptionMock: any;
  let createClient: sinon.SinonStub;
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
  });

  afterEach(() => {
    sandbox.restore();
  });

  describe('constructor', () => {
    describe('when the scopedEnvKey is defined', () => {
      beforeEach(() => {
        client = getInstance({
          topic: 'topic',
          replyTopic: 'replyTopic',
          replySubscription: 'replySubscription',
          scopedEnvKey: 'my-key',
        });
      });

      it('should set the scopedEnvKey on topics and subscriptions', () => {
        expect(client['topicName']).to.be.eq('my-keytopic');
        expect(client['replyTopicName']).to.be.eq('my-keyreplyTopic');
        expect(client['replySubscriptionName']).to.be.eq(
          'my-keyreplySubscription',
        );
      });
    });

    describe('when the scopedEnvKey is defined and names are full resource names', () => {
      beforeEach(() => {
        client = getInstance({
          topic: 'projects/other/topics/orders',
          replyTopic: 'projects/mine/topics/orders-reply',
          replySubscription: 'replySubscription',
          scopedEnvKey: 'my-key',
        });
      });

      it('should use the full resource names as they are and scope the others', () => {
        expect(client['topicName']).to.be.eq('projects/other/topics/orders');
        expect(client['replyTopicName']).to.be.eq(
          'projects/mine/topics/orders-reply',
        );
        expect(client['replySubscriptionName']).to.be.eq(
          'my-keyreplySubscription',
        );
      });
    });

    describe('when the replyTopic and the replySubscription are not defined', () => {
      beforeEach(() => {
        client = getInstance({
          topic: 'topic',
          scopedEnvKey: 'my-key',
        });
      });

      it('should set the scopedEnvKey on topics and subscriptions', () => {
        expect(client['topicName']).to.be.eq('my-keytopic');
        expect(client['replyTopicName']).to.be.eq(undefined);
        expect(client['replySubscriptionName']).to.be.eq(undefined);
      });
    });
  });

  describe('connect', () => {
    describe('when is not connected', () => {
      describe('when init is true', () => {
        beforeEach(async () => {
          client = getInstance({
            replyTopic: 'replyTopic',
            replySubscription: 'replySubcription',
          });
          try {
            client['client'] = null;
            await client.connect();
          } catch {}
        });

        it('should call "createClient" once', async () => {
          expect(createClient.called).to.be.true;
        });

        it('should call "client.topic" once', async () => {
          expect(pubsub.topic.called).to.be.true;
        });

        it('should call "topic.exists" once', async () => {
          expect(topicMock.exists.called).to.be.false;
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

      describe('when init is false', () => {
        describe('when check existence is true', () => {
          beforeEach(async () => {
            client = getInstance({
              replyTopic: 'replyTopic',
              replySubscription: 'replySubcription',
              init: false,
            });
            try {
              client['client'] = null;
              await client.connect();
            } catch {}
          });

          it('should call "createClient" once', async () => {
            expect(createClient.called).to.be.true;
          });

          it('should call "client.topic" once', async () => {
            expect(pubsub.topic.called).to.be.true;
          });

          it('should call "topic.exists" once', async () => {
            expect(topicMock.exists.called).to.be.true;
          });

          it('should call "topic.create" once', async () => {
            expect(topicMock.create.called).to.be.false;
          });

          it('should call "topic.subscription" once', async () => {
            expect(topicMock.subscription.called).to.be.true;
          });

          it('should call "subscription.create" once', async () => {
            expect(subscriptionMock.create.called).to.be.false;
          });

          it('should listen to message, error and close', async () => {
            expect(
              subscriptionMock.on
                .getCalls()
                .map((call: sinon.SinonSpyCall) => call.args[0]),
            ).to.eql(['message', 'error', 'close']);
          });
        });

        describe('when check existence is false', () => {
          beforeEach(async () => {
            client = getInstance({
              replyTopic: 'replyTopic',
              replySubscription: 'replySubscription',
              init: false,
              checkExistence: false,
            });

            try {
              client['client'] = null;
              await client.connect();
            } catch {}
          });

          it('should call "createClient" once', () => {
            expect(createClient.called).to.be.true;
          });

          it('should call "client.topic" once', () => {
            expect(pubsub.topic.called).to.be.true;
          });

          it('should not call "topic.exists" once', () => {
            expect(topicMock.exists.called).to.be.false;
          });

          it('should not call "topic.create" once', () => {
            expect(topicMock.create.called).to.be.false;
          });

          it('should call "topic.subscription" once', () => {
            expect(topicMock.subscription.called).to.be.true;
          });

          it('should not call "subscription.exists" once', () => {
            expect(subscriptionMock.exists.called).to.be.false;
          });

          it('should listen to message, error and close', () => {
            expect(
              subscriptionMock.on
                .getCalls()
                .map((call: sinon.SinonSpyCall) => call.args[0]),
            ).to.eql(['message', 'error', 'close']);
          });
        });
      });
    });

    describe('when is connected', () => {
      beforeEach(async () => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubcription',
        });

        await client.connect();
        sandbox.resetHistory();
        await client.connect();
      });

      it('should not call "createClient"', async () => {
        expect(createClient.called).to.be.false;
      });

      it('should not call "client.topic"', async () => {
        expect(pubsub.topic.called).to.be.false;
      });

      it('should not call "topic.create"', async () => {
        expect(topicMock.create.called).to.be.false;
      });

      it('should not call "topic.subscription"', async () => {
        expect(topicMock.subscription.called).to.be.false;
      });

      it('should not call "subscription.create"', async () => {
        expect(subscriptionMock.create.called).to.be.false;
      });

      it('should not call "subscription.on"', async () => {
        expect(subscriptionMock.on.callCount).to.eq(0);
      });
    });

    describe('when called while connecting', () => {
      let resolveCreate: () => void;

      beforeEach(() => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubcription',
        });
        topicMock.create = sandbox
          .stub()
          .returns(new Promise<void>((resolve) => (resolveCreate = resolve)));
      });

      it('should connect once and resolve every call after the connection is set up', async () => {
        const order: string[] = [];
        const first = client.connect().then(() => order.push('first'));
        const second = client.connect().then(() => order.push('second'));

        await new Promise((resolve) => setImmediate(resolve));
        expect(order).to.eql([]);

        resolveCreate();
        await Promise.all([first, second]);

        expect(order).to.eql(['first', 'second']);
        expect(createClient.calledOnce).to.be.true;
        expect(subscriptionMock.on.calledWith('message')).to.be.true;
      });

      it('should not publish an event before the connection is set up', async () => {
        const events = [1, 2, 3].map((data) =>
          lastValueFrom(client.emit('event', data)),
        );

        await new Promise((resolve) => setImmediate(resolve));
        expect(topicMock.publishMessage.called).to.be.false;

        resolveCreate();
        await Promise.all(events);

        const published = topicMock.publishMessage
          .getCalls()
          .map((call: sinon.SinonSpyCall) => body(call.args[0]).data);
        expect(published).to.eql([1, 2, 3]);
      });
    });

    describe('when connecting fails', () => {
      beforeEach(() => {
        client = getInstance({});
        topicMock.create = sandbox.stub().rejects({ code: 7 });
      });

      it('should close the client and connect again on the next call', async () => {
        let error: any;
        try {
          await client.connect();
        } catch (err) {
          error = err;
        }

        expect(error).to.include({ code: 7 });
        expect(pubsub.close.calledOnce).to.be.true;
        expect(client['client']).to.be.null;
        expect(client['topic']).to.be.null;

        topicMock.create = sandbox.stub().resolves();
        await client.connect();

        expect(createClient.calledTwice).to.be.true;
        expect(client['topic']).to.eq(topicMock);
      });
    });

    describe('when topicInit and topicCheckExistence are false', () => {
      let replyTopicMock: any;

      beforeEach(async () => {
        client = getInstance({
          topic: 'topic',
          replyTopic: 'replyTopic',
          replySubscription: 'replySubscription',
          topicInit: false,
          topicCheckExistence: false,
        });

        replyTopicMock = {
          ...topicMock,
          create: sandbox.stub().resolves(),
          exists: sandbox.stub().resolves([true]),
        };
        pubsub.topic.callsFake((name: string) =>
          name === 'replyTopic' ? replyTopicMock : topicMock,
        );

        await client.connect();
      });

      it('should neither create nor check the request topic', () => {
        expect(topicMock.create.called).to.be.false;
        expect(topicMock.exists.called).to.be.false;
      });

      it('should still create the reply topic and subscription', () => {
        expect(replyTopicMock.create.called).to.be.true;
        expect(subscriptionMock.create.called).to.be.true;
      });
    });

    describe('when topicInit is false and the topic does not exist', () => {
      beforeEach(() => {
        client = getInstance({ topic: 'topic', topicInit: false });
        topicMock.exists.resolves([false]);
      });

      it('should fail to connect', async () => {
        let error: Error | undefined;
        try {
          await client.connect();
        } catch (err) {
          error = err as Error;
        }

        expect(error?.message).to.contain('topic topic does not exist');
        expect(topicMock.create.called).to.be.false;
      });
    });

    describe('when init is false and the reply subscription does not exist', () => {
      beforeEach(() => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubscription',
          init: false,
        });
        subscriptionMock.exists.resolves([false]);
      });

      it('should fail to connect, naming the subscription', async () => {
        let error: Error | undefined;
        try {
          await client.connect();
        } catch (err) {
          error = err as Error;
        }

        expect(error?.message).to.eq(
          'PubSub client is not connected: subscription replySubscription does not exist',
        );
      });
    });

    describe('when init is false and topicInit is true', () => {
      beforeEach(async () => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubscription',
          init: false,
          topicInit: true,
        });

        await client.connect();
      });

      it('should create the request topic and only check the reply resources', () => {
        expect(topicMock.create.calledOnce).to.be.true;
        expect(topicMock.exists.calledOnce).to.be.true;
        expect(subscriptionMock.create.called).to.be.false;
        expect(subscriptionMock.exists.called).to.be.true;
      });
    });

    describe('when replySubscriptionFilter is provided', () => {
      const filter = 'attributes.type = "reply"';

      beforeEach(async () => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubscription',
          replySubscriptionFilter: filter,
        });

        try {
          client['client'] = null;
          await client.connect();
        } catch {}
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

    describe('when replySubscriptionOptions are provided', () => {
      const replySubscriptionOptions = {
        ackDeadlineSeconds: 30,
        retryPolicy: {
          minimumBackoff: { seconds: 10 },
          maximumBackoff: { seconds: 600 },
        },
      };

      beforeEach(async () => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubscription',
          replySubscriptionOptions,
        });

        try {
          client['client'] = null;
          await client.connect();
        } catch {}
      });

      it('should call "pubsub.createSubscription" with the options', () => {
        expect(pubsub.createSubscription.called).to.be.true;
        const args = pubsub.createSubscription.getCall(0).args;
        expect(args[2]).to.eql(replySubscriptionOptions);
      });

      it('should not call "subscription.create"', () => {
        expect(subscriptionMock.create.called).to.be.false;
      });
    });

    describe('when replySubscriptionOptions are provided with replySubscriptionFilter', () => {
      const filter = 'attributes.type = "reply"';

      beforeEach(async () => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubscription',
          replySubscriptionOptions: {
            ackDeadlineSeconds: 30,
            filter: 'attributes.type = "other"',
          },
          replySubscriptionFilter: filter,
        });

        try {
          client['client'] = null;
          await client.connect();
        } catch {}
      });

      it('should merge them, with replySubscriptionFilter taking precedence', () => {
        const args = pubsub.createSubscription.getCall(0).args;
        expect(args[2]).to.eql({ ackDeadlineSeconds: 30, filter });
      });
    });

    describe('when replySubscriptionFilter is not provided', () => {
      beforeEach(async () => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubscription',
        });

        try {
          client['client'] = null;
          await client.connect();
        } catch {}
      });

      it('should call "subscription.create" without filter', () => {
        expect(subscriptionMock.create.called).to.be.true;
      });

      it('should not call "pubsub.createSubscription"', () => {
        expect(pubsub.createSubscription.called).to.be.false;
      });
    });
  });

  describe('publish', () => {
    for (const options of [
      {},
      { replyTopic: 'replyTopic' },
      { replySubscription: 'replySubscription' },
    ]) {
      describe(`with the reply options ${JSON.stringify(options)}`, () => {
        beforeEach(() => {
          client = getInstance(options);
          (client as any).topic = topicMock;
        });

        it('should fail the request without publishing it', () => {
          const callback = sandbox.spy();

          client['publish']({ pattern: 'test', data: 'data' }, callback);

          expect(topicMock.publishMessage.called).to.be.false;
          expect(client['routingMap'].size).to.be.eq(0);
          expect(callback.calledOnce).to.be.true;
          expect(callback.getCall(0).args[0].err.message).to.contain(
            'needs the replyTopic and replySubscription options',
          );
        });
      });
    }

    describe('useAttributes=false', () => {
      const pattern = 'test';
      const msg = { pattern, data: 'data' };

      beforeEach(() => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubcription',
        });

        (client as any).topic = topicMock;
      });

      it('should send message to a proper topic', () => {
        client['publish'](msg, () => {
          expect(topicMock.publishMessage.called).to.be.true;
          expect(body(topicMock.publishMessage.getCall(0).args[0])).to.be.eql(
            msg,
          );
        });
      });

      it('should remove listener from routing map on dispose', () => {
        client['publish'](msg, () => ({}))();

        expect(client['routingMap'].size).to.be.eq(0);
      });

      it('should call callback on error', () => {
        const callback = sandbox.spy();
        sinon.stub(client, 'assignPacketId' as any).callsFake(() => {
          throw new Error();
        });
        client['publish'](msg, callback);
        expect(callback.called).to.be.true;
        expect(callback.getCall(0).args[0].err).to.be.instanceof(Error);
      });
    });

    describe('useAttributes=true', () => {
      const pattern = 'test';
      const msg = { pattern, data: 'data' };

      beforeEach(() => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubcription',
          useAttributes: true,
        });

        (client as any).topic = topicMock;
      });

      it('should send message to a proper topic', () => {
        client['publish'](msg, () => {});

        expect(topicMock.publishMessage.called).to.be.true;
        const message = topicMock.publishMessage.getCall(0).args[0];
        expect(body(message)).to.be.eql(msg.data);
        expect(message.attributes.pattern).to.be.eql(pattern);
        expect(message.attributes.id).to.be.not.empty;
      });

      it('should send an object pattern as a string attribute', () => {
        client['publish']({ pattern: { cmd: 'sum' }, data: 'data' }, () => {});

        const message = topicMock.publishMessage.getCall(0).args[0];
        expect(message.attributes.pattern).to.be.eq('{"cmd":"sum"}');
      });
    });
  });

  describe('reply subscription', () => {
    const createReply = (data: string) => ({
      id: 'reply-1',
      data: Buffer.from(data),
      attributes: {},
      ack: sandbox.spy(),
      nack: sandbox.spy(),
    });

    const receive = async (reply: ReturnType<typeof createReply>) => {
      const onMessage = subscriptionMock.on
        .getCalls()
        .find((call: sinon.SinonSpyCall) => call.args[0] === 'message');
      await onMessage.args[1](reply);
    };

    for (const noAck of [true, false]) {
      describe(`when noAck is ${noAck}`, () => {
        beforeEach(async () => {
          client = getInstance({
            replyTopic: 'replyTopic',
            replySubscription: 'replySubscription',
            noAck,
          });
          await client.connect();
          sandbox.stub(client['logger'], 'debug');
          sandbox.stub(client['logger'], 'error');
        });

        it('should ack and drop a reply that no pending request waits for', async () => {
          const reply = createReply(
            JSON.stringify({ id: 'unknown', response: 1, isDisposed: true }),
          );
          await receive(reply);
          expect(reply.ack.calledOnce).to.be.true;
          expect(reply.nack.called).to.be.false;
        });

        it('should ack and drop a reply that is not JSON', async () => {
          const reply = createReply('not json');
          await receive(reply);
          expect(reply.ack.calledOnce).to.be.true;
          expect(reply.nack.called).to.be.false;
        });

        it('should ack a reply to a pending request', async () => {
          const callback = sandbox.spy();
          client['routingMap'].set('1', callback);
          const reply = createReply(
            JSON.stringify({ id: '1', response: 1, isDisposed: true }),
          );
          await receive(reply);
          expect(callback.calledOnce).to.be.true;
          expect(reply.ack.calledOnce).to.be.true;
          expect(reply.nack.called).to.be.false;
        });
      });
    }
  });

  describe('handleResponse', () => {
    let callback: any;
    const id = '1';

    beforeEach(() => {
      callback = sandbox.spy();
    });

    describe('when disposed', () => {
      beforeEach(() => {
        client['routingMap'].set(id, callback);
        client.handleResponse({
          data: Buffer.from(JSON.stringify({ id, isDisposed: true })),
          attributes: {},
        });
      });

      it('should emit disposed callback', () => {
        expect(callback.called).to.be.true;
        expect(
          callback.calledWith({
            err: undefined,
            response: undefined,
            isDisposed: true,
          }),
        ).to.be.true;
      });
    });

    describe('when not disposed', () => {
      let buffer: any;

      beforeEach(() => {
        buffer = { id, err: undefined, response: 'res' };
        client['routingMap'].set(id, callback);
        client.handleResponse({
          data: Buffer.from(JSON.stringify(buffer)),
          attributes: {},
        });
      });

      it('should not close server', () => {
        expect(pubsub.close.called).to.be.false;
      });

      it('should call callback with error and response data', () => {
        expect(callback.called).to.be.true;
        expect(
          callback.calledWith({
            err: buffer.err,
            response: buffer.response,
          }),
        ).to.be.true;
      });
    });

    describe('when the replies of a stream arrive out of order', () => {
      const reply = (body: object, attributes: Record<string, string>) => ({
        data: Buffer.from(JSON.stringify({ id, ...body })),
        attributes,
      });

      // Subscribes to a request the way ClientProxy#send() does, and returns
      // the values it emits and how it ends
      const request = () => {
        const result = {
          values: [] as unknown[],
          error: undefined as unknown,
          completed: false,
        };
        const callback = client['createObserver']({
          next: (value: unknown) => result.values.push(value),
          error: (err: unknown) => (result.error = err),
          complete: () => (result.completed = true),
        } as any);
        const teardown = client['publish']({ pattern: 'p', data: 1 }, callback);
        return { result, teardown };
      };

      beforeEach(() => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubscription',
        });
        (client as any).topic = topicMock;
        sandbox
          .stub(client, 'assignPacketId' as any)
          .callsFake((packet) => Object.assign(packet as object, { id }));
      });

      it('should emit every value in order and complete after the last one', async () => {
        const { result } = request();

        await client.handleResponse(
          reply(
            { response: 5, isDisposed: true },
            { id, stream: 'a', seq: '4' },
          ),
        );
        await client.handleResponse(
          reply({ response: 3 }, { id, stream: 'a', seq: '2' }),
        );
        await client.handleResponse(
          reply({ response: 1 }, { id, stream: 'a', seq: '0' }),
        );
        expect(result.values).to.eql([1]);
        await client.handleResponse(
          reply({ response: 4 }, { id, stream: 'a', seq: '3' }),
        );
        await client.handleResponse(
          reply({ response: 2 }, { id, stream: 'a', seq: '1' }),
        );

        expect(result.values).to.eql([1, 2, 3, 4, 5]);
        expect(result.completed).to.be.true;
        expect(client['replySequences'].size).to.eq(0);
      });

      it('should drop a reply that is delivered again', async () => {
        const { result } = request();

        await client.handleResponse(
          reply({ response: 1 }, { id, stream: 'a', seq: '0' }),
        );
        await client.handleResponse(
          reply({ response: 3 }, { id, stream: 'a', seq: '2' }),
        );
        expect(
          await client.handleResponse(
            reply({ response: 1 }, { id, stream: 'a', seq: '0' }),
          ),
        ).to.be.true;
        expect(
          await client.handleResponse(
            reply({ response: 3 }, { id, stream: 'a', seq: '2' }),
          ),
        ).to.be.true;
        await client.handleResponse(
          reply({ isDisposed: true }, { id, stream: 'a', seq: '3' }),
        );
        await client.handleResponse(
          reply({ response: 2 }, { id, stream: 'a', seq: '1' }),
        );

        expect(result.values).to.eql([1, 2, 3]);
        expect(result.completed).to.be.true;
      });

      it('should fail only once every earlier value has been emitted', async () => {
        const { result } = request();

        await client.handleResponse(
          reply(
            { err: 'boom', isDisposed: true },
            { id, stream: 'a', seq: '1' },
          ),
        );
        expect(result.error).to.be.undefined;
        await client.handleResponse(
          reply({ response: 1 }, { id, stream: 'a', seq: '0' }),
        );

        expect(result.values).to.eql([1]);
        expect(result.error).to.eq('boom');
      });

      it('should forget the replies held for a request that stopped waiting', async () => {
        const { result, teardown } = request();

        await client.handleResponse(
          reply({ response: 2 }, { id, stream: 'a', seq: '1' }),
        );
        expect(client['replySequences'].size).to.eq(1);
        teardown();

        expect(client['replySequences'].size).to.eq(0);
        expect(
          await client.handleResponse(
            reply({ response: 1 }, { id, stream: 'a', seq: '0' }),
          ),
        ).to.be.false;
        expect(result.values).to.eql([]);
      });

      it('should order the replies of each server that answers the request apart', async () => {
        const { result } = request();

        await client.handleResponse(
          reply({ response: 2 }, { id, stream: 'a', seq: '1' }),
        );
        await client.handleResponse(
          reply({ response: 10 }, { id, stream: 'b', seq: '0' }),
        );
        await client.handleResponse(
          reply({ response: 1 }, { id, stream: 'a', seq: '0' }),
        );
        await client.handleResponse(
          reply({ response: 20 }, { id, stream: 'b', seq: '1' }),
        );

        expect(result.values).to.eql([10, 1, 2, 20]);
        expect(result.completed).to.be.false;
      });

      it('should emit the replies of a server that does not number them as they arrive', async () => {
        const { result } = request();

        await client.handleResponse(reply({ response: 1 }, { id }));
        await client.handleResponse(
          reply({ response: 2, isDisposed: true }, { id }),
        );

        expect(result.values).to.eql([1, 2]);
        expect(result.completed).to.be.true;
      });
    });
  });

  describe('close', () => {
    beforeEach(async () => {
      client = getInstance({
        replyTopic: 'replyTopic',
        replySubscription: 'replySubcription',
      });
      await client.connect();
      await client.close();
    });

    it('should call "replySubscription.close"', function () {
      expect(subscriptionMock.close.called).to.be.true;
    });

    it('should close() pubsub', () => {
      expect(pubsub.close.called).to.be.true;
    });

    it('should set "client" to null', () => {
      expect((client as any).client).to.be.null;
    });

    it('should set "topic" to null', () => {
      expect((client as any).topic).to.be.null;
    });

    it('should set "replySubscription" to null', () => {
      expect((client as any).replySubscription).to.be.null;
    });

    it('should connect again on the next call', async () => {
      sandbox.resetHistory();
      await client.connect();
      expect(createClient.calledOnce).to.be.true;
    });
  });

  describe('ephemeralReplies', () => {
    const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
    const replyOptions = {
      topic: 'topic',
      replyTopic: 'reply_topic',
      replySubscription: 'reply_subscription',
      ephemeralReplies: true,
    };
    // The names the client created its reply topic and subscription with
    const created = () => {
      const [topicName, subscriptionName, options] =
        pubsub.createSubscription.lastCall.args;
      return { topicName, subscriptionName, options };
    };

    it('should create a reply topic and subscription of its own, with the same random suffix', async () => {
      client = getInstance(replyOptions);
      await client.connect();

      const { topicName, subscriptionName } = created();
      const suffix = topicName.slice('reply_topic-'.length);
      expect(topicName).to.match(new RegExp(`^reply_topic-${UUID}$`));
      expect(subscriptionName).to.eq(`reply_subscription-${suffix}`);
      expect(pubsub.topic.calledWith(topicName)).to.be.true;
      expect(client['replyTopicName']).to.eq(topicName);
      expect(client['replySubscriptionName']).to.eq(subscriptionName);
    });

    it('should give the reply subscription an expiration and a retention that Pub/Sub accepts', async () => {
      client = getInstance(replyOptions);
      await client.connect();

      expect(created().options).to.eql({
        messageRetentionDuration: { seconds: 3600 },
        expirationPolicy: { ttl: { seconds: 86400 } },
      });
    });

    it('should let replySubscriptionOptions and replySubscriptionFilter override and extend them', async () => {
      client = getInstance({
        ...replyOptions,
        replySubscriptionOptions: {
          expirationPolicy: { ttl: { seconds: 172800 } },
          ackDeadlineSeconds: 30,
        },
        replySubscriptionFilter: 'attributes.tenant = "acme"',
      });
      await client.connect();

      expect(created().options).to.eql({
        messageRetentionDuration: { seconds: 3600 },
        expirationPolicy: { ttl: { seconds: 172800 } },
        ackDeadlineSeconds: 30,
        filter: 'attributes.tenant = "acme"',
      });
    });

    it('should scope the names with scopedEnvKey', async () => {
      client = getInstance({ ...replyOptions, scopedEnvKey: 'dev-' });
      await client.connect();

      expect(created().topicName).to.match(
        new RegExp(`^dev-reply_topic-${UUID}$`),
      );
    });

    it('should create them even when init is false', async () => {
      client = getInstance({ ...replyOptions, init: false });
      await client.connect();

      expect(pubsub.createSubscription.calledOnce).to.be.true;
      // The reply topic: the topic named in topic is only checked
      expect(topicMock.create.calledOnce).to.be.true;
      expect(subscriptionMock.exists.called).to.be.false;
    });

    it('should send requests with the reply topic of the connection in replyTo', async () => {
      client = getInstance(replyOptions);
      await client.connect();

      client['publish']({ pattern: 'p', data: 1 }, () => {});

      expect(
        topicMock.publishMessage.lastCall.args[0].attributes.replyTo,
      ).to.eq(created().topicName);
    });

    it('should delete the reply subscription, then the reply topic, on close', async () => {
      client = getInstance(replyOptions);
      await client.connect();
      const { topicName, subscriptionName } = created();

      await client.close();

      expect(pubsub.subscription.calledWith(subscriptionName)).to.be.true;
      expect(pubsub.topic.lastCall.args[0]).to.eq(topicName);
      expect(subscriptionMock.delete.calledOnce).to.be.true;
      expect(topicMock.delete.calledOnce).to.be.true;
      expect(subscriptionMock.delete.calledBefore(topicMock.delete)).to.be.true;
      expect(subscriptionMock.close.calledBefore(subscriptionMock.delete)).to.be
        .true;
      expect(topicMock.delete.calledBefore(pubsub.close)).to.be.true;
      expect(client['replyTopicName']).to.eq('reply_topic');
    });

    it('should name new ones on the next connection', async () => {
      client = getInstance(replyOptions);
      await client.connect();
      const first = created().topicName;
      await client.close();

      await client.connect();

      expect(created().topicName).to.match(new RegExp(`^reply_topic-${UUID}$`));
      expect(created().topicName).to.not.eq(first);
    });

    it('should delete the reply topic when creating the subscription fails', async () => {
      client = getInstance(replyOptions);
      pubsub.createSubscription.rejects(new Error('PERMISSION_DENIED'));
      subscriptionMock.delete.rejects({ code: 5, message: 'NOT_FOUND' });

      let error: Error | undefined;
      try {
        await client.connect();
      } catch (err) {
        error = err as Error;
      }

      expect(error?.message).to.eq('PERMISSION_DENIED');
      expect(topicMock.delete.calledOnce).to.be.true;
      expect(pubsub.topic.lastCall.args[0]).to.match(
        new RegExp(`^reply_topic-${UUID}$`),
      );
    });

    it('should not delete the configured reply topic when the connection fails before naming its own', async () => {
      client = getInstance(replyOptions);
      topicMock.create.onFirstCall().rejects(new Error('PERMISSION_DENIED'));

      try {
        await client.connect();
      } catch {}

      expect(topicMock.delete.called).to.be.false;
      expect(subscriptionMock.delete.called).to.be.false;
    });

    it('should not delete anything without ephemeralReplies', async () => {
      client = getInstance({ ...replyOptions, ephemeralReplies: false });
      await client.connect();
      await client.close();

      expect(pubsub.topic.calledWith('reply_topic')).to.be.true;
      expect(topicMock.delete.called).to.be.false;
      expect(subscriptionMock.delete.called).to.be.false;
    });
  });

  describe('close while connecting', () => {
    it('should wait for the connection and close what it created', async () => {
      client = getInstance({
        replyTopic: 'replyTopic',
        replySubscription: 'replySubcription',
      });
      // Assigned by the Promise executor, which runs synchronously
      let resolveCreate!: () => void;
      topicMock.create = sandbox
        .stub()
        .returns(new Promise<void>((resolve) => (resolveCreate = resolve)));

      const connection = client.connect();
      const closing = client.close();

      await new Promise((resolve) => setImmediate(resolve));
      expect(pubsub.close.called).to.be.false;

      resolveCreate();
      await Promise.all([connection, closing]);

      expect(subscriptionMock.close.calledOnce).to.be.true;
      expect(pubsub.close.calledOnce).to.be.true;
      expect(client['client']).to.be.null;
    });
  });

  describe('dispatchEvent', () => {
    describe('useAttributes=false', () => {
      const msg = { pattern: 'pattern', data: 'data' };

      beforeEach(() => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubcription',
        });
        (client as any).topic = topicMock;
      });

      it('should publish packet', async () => {
        await client['dispatchEvent'](msg);
        expect(topicMock.publishMessage.called).to.be.true;
      });

      it('should publish packet with proper data', async () => {
        await client['dispatchEvent'](msg);
        expect(body(topicMock.publishMessage.getCall(0).args[0])).to.be.eql(
          msg,
        );
      });

      it('should throw error', async () => {
        topicMock.publishMessage.callsFake((a: any, b: any, c: any, d: any) =>
          d(new Error()),
        );
        client['dispatchEvent'](msg).catch((err) =>
          expect(err).to.be.instanceOf(Error),
        );
      });
    });

    describe('useAttributes=true', () => {
      const msg = { pattern: 'pattern', data: 'data' };

      beforeEach(() => {
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubcription',
          useAttributes: true,
        });
        (client as any).topic = topicMock;
      });

      it('should publish packet', async () => {
        await client['dispatchEvent'](msg);
        expect(topicMock.publishMessage.called).to.be.true;
      });

      it('should publish packet with proper data', async () => {
        await client['dispatchEvent'](msg);
        const message = topicMock.publishMessage.getCall(0).args[0];
        expect(body(message)).to.be.eql(msg.data);
        expect(message.attributes.pattern).to.be.eql(msg.pattern);
      });

      it('should throw error', async () => {
        topicMock.publishMessage.callsFake((a: any, b: any, c: any, d: any) =>
          d(new Error()),
        );
        client['dispatchEvent'](msg).catch((err) =>
          expect(err).to.be.instanceOf(Error),
        );
      });
    });
  });

  describe('GCPubSubRecord', () => {
    const record = new GCPubSubRecordBuilder({ value: 1 })
      .setOptions({ attributes: { tenant: 'acme' } })
      .setOptions({ orderingKey: 'order-1' })
      .build();

    for (const useAttributes of [false, true]) {
      describe(`useAttributes=${useAttributes}`, () => {
        beforeEach(() => {
          client = getInstance({
            replyTopic: 'replyTopic',
            replySubscription: 'replySubcription',
            useAttributes,
          });
          (client as any).topic = topicMock;
        });

        it('should publish an event with the record attributes and ordering key', async () => {
          await client['dispatchEvent']({ pattern: 'event', data: record });

          const message = topicMock.publishMessage.getCall(0).args[0];
          expect(message.orderingKey).to.eq('order-1');
          expect(message.attributes.tenant).to.eq('acme');
          expect(useAttributes ? body(message) : body(message).data).to.eql({
            value: 1,
          });
        });

        it('should publish a request with the record attributes and ordering key', () => {
          client['publish']({ pattern: 'cmd', data: record }, () => {});

          const message = topicMock.publishMessage.getCall(0).args[0];
          expect(message.orderingKey).to.eq('order-1');
          expect(message.attributes.tenant).to.eq('acme');
          expect(message.attributes.replyTo).to.eq('replyTopic');
          expect(useAttributes ? body(message) : body(message).data).to.eql({
            value: 1,
          });
        });

        for (const key of ['pattern', 'id', 'replyTo', 'timeout']) {
          it(`should reject an event whose record sets the reserved "${key}" attribute`, async () => {
            const data = new GCPubSubRecord(1, { attributes: { [key]: 'x' } });

            let error: Error | undefined;
            try {
              await client['dispatchEvent']({ pattern: 'event', data });
            } catch (err) {
              error = err as Error;
            }

            expect(error?.message).to.include(`"${key}"`);
            expect(topicMock.publishMessage.called).to.be.false;
          });

          it(`should reject a request whose record sets the reserved "${key}" attribute`, () => {
            const data = new GCPubSubRecord(1, { attributes: { [key]: 'x' } });
            const callback = sandbox.spy();

            client['publish']({ pattern: 'cmd', data }, callback);

            expect(callback.getCall(0).args[0].err.message).to.include(
              `"${key}"`,
            );
            expect(topicMock.publishMessage.called).to.be.false;
            expect(client['routingMap'].size).to.eq(0);
          });
        }
      });
    }

    it('should publish plain data without an ordering key', async () => {
      client = getInstance({});
      (client as any).topic = topicMock;

      await client['dispatchEvent']({ pattern: 'event', data: 'data' });

      const message = topicMock.publishMessage.getCall(0).args[0];
      expect(message).to.not.have.property('orderingKey');
      expect(message.attributes).to.eql({});
    });

    it('should pass the record data, not the record, to the serializer', async () => {
      const serialize = sandbox.stub().callsFake((packet) => packet);
      client = getInstance({ serializer: { serialize } });
      (client as any).topic = topicMock;

      await client['dispatchEvent']({ pattern: 'event', data: record });

      expect(serialize.getCall(0).args[0].data).to.eql({ value: 1 });
    });
  });

  describe('timeout', () => {
    // Subscribes to a request the way ClientProxy#send() does
    const request = (data: unknown) => {
      const result = {
        values: [] as unknown[],
        error: undefined as unknown,
        completed: false,
      };
      const callback = client['createObserver']({
        next: (value: unknown) => result.values.push(value),
        error: (err: unknown) => (result.error = err),
        complete: () => (result.completed = true),
      } as any);
      const teardown = client['publish']({ pattern: 'p', data }, callback);
      return { result, teardown };
    };
    const published = () => topicMock.publishMessage.getCall(0).args[0];

    for (const useAttributes of [false, true]) {
      describe(`useAttributes=${useAttributes}`, () => {
        beforeEach(() => {
          client = getInstance({
            replyTopic: 'replyTopic',
            replySubscription: 'replySubscription',
            useAttributes,
            requestTimeout: 5000,
          });
          (client as any).topic = topicMock;
        });

        it('should send requestTimeout in the timeout attribute of a request', () => {
          request(1);

          expect(published().attributes.timeout).to.eq('5000');
          expect(published().attributes.replyTo).to.eq('replyTopic');
        });

        it('should send the record timeout instead of requestTimeout', () => {
          request(new GCPubSubRecord(1, { timeout: 200 }));

          expect(published().attributes.timeout).to.eq('200');
        });

        it('should send the record timeout of an event', async () => {
          await client['dispatchEvent']({
            pattern: 'event',
            data: new GCPubSubRecord(1, { timeout: 200 }),
          });

          expect(published().attributes.timeout).to.eq('200');
        });

        it('should not apply requestTimeout to an event', async () => {
          await client['dispatchEvent']({ pattern: 'event', data: 1 });

          expect(published().attributes).to.not.have.property('timeout');
        });
      });
    }

    it('should not send a timeout attribute when none is set', () => {
      client = getInstance({
        replyTopic: 'replyTopic',
        replySubscription: 'replySubscription',
      });
      (client as any).topic = topicMock;

      request(1);

      expect(published().attributes).to.not.have.property('timeout');
    });

    it('should round a timeout up to whole milliseconds', () => {
      client = getInstance({
        replyTopic: 'replyTopic',
        replySubscription: 'replySubscription',
        requestTimeout: 1.2,
      });
      (client as any).topic = topicMock;

      request(1);

      expect(published().attributes.timeout).to.eq('2');
    });

    for (const requestTimeout of [0, -1, NaN, Infinity, '100' as any]) {
      it(`should reject a requestTimeout of ${String(requestTimeout)}`, () => {
        expect(() => new GCPubSubClient({ requestTimeout })).to.throw(
          'requestTimeout must be a positive number of milliseconds',
        );
      });
    }

    it('should fail a request whose record timeout is invalid, without publishing it', () => {
      client = getInstance({
        replyTopic: 'replyTopic',
        replySubscription: 'replySubscription',
      });
      (client as any).topic = topicMock;

      const { result } = request(new GCPubSubRecord(1, { timeout: -5 }));

      expect((result.error as Error).message).to.include(
        'GCPubSubRecord timeout must be a positive number',
      );
      expect(topicMock.publishMessage.called).to.be.false;
      expect(client['routingMap'].size).to.eq(0);
    });

    describe('when the reply does not come in time', () => {
      let clock: sinon.SinonFakeTimers;

      beforeEach(() => {
        clock = sandbox.useFakeTimers();
        client = getInstance({
          replyTopic: 'replyTopic',
          replySubscription: 'replySubscription',
          requestTimeout: 1000,
        });
        (client as any).topic = topicMock;
      });

      it('should fail the request with a TimeoutError and forget it', () => {
        const { result, teardown } = request(1);

        clock.tick(999);
        expect(result.error).to.be.undefined;

        clock.tick(1);
        expect(result.error).to.be.instanceOf(TimeoutError);

        // As the observable does on error
        teardown();
        expect(client['routingMap'].size).to.eq(0);
      });

      it('should not fail a request answered in time', async () => {
        sandbox
          .stub(client, 'assignPacketId' as any)
          .callsFake((packet) =>
            Object.assign(packet as object, { id: 'req-1' }),
          );
        const { result, teardown } = request(1);

        await client.handleResponse({
          data: Buffer.from(
            JSON.stringify({ id: 'req-1', response: 3, isDisposed: true }),
          ),
          attributes: { id: 'req-1' },
        });
        // As the observable does on complete
        teardown();
        clock.tick(1000);

        expect(result.values).to.eql([3]);
        expect(result.completed).to.be.true;
        expect(result.error).to.be.undefined;
      });

      it('should not fail a request unsubscribed from', () => {
        const { result, teardown } = request(1);

        teardown();
        clock.tick(1000);

        expect(result.error).to.be.undefined;
      });
    });
  });

  describe('resumePublishing', () => {
    it('should resume publishing for the ordering key on the topic', () => {
      client = getInstance({});
      (client as any).topic = topicMock;

      client.resumePublishing('order-1');

      expect(topicMock.resumePublishing.calledWith('order-1')).to.be.true;
    });

    it('should do nothing when not connected', () => {
      client = getInstance({});

      expect(() => client.resumePublishing('order-1')).to.not.throw();
    });
  });

  describe('primitive payloads', () => {
    const payloads = [0, 5, '', 'hello', false, true];

    for (const useAttributes of [false, true]) {
      describe(`useAttributes=${useAttributes}`, () => {
        beforeEach(() => {
          client = getInstance({
            replyTopic: 'replyTopic',
            replySubscription: 'replySubcription',
            useAttributes,
          });
          (client as any).topic = topicMock;
        });

        for (const payload of payloads) {
          it(`should publish an event with ${JSON.stringify(payload)} as its body`, async () => {
            await client['dispatchEvent']({ pattern: 'event', data: payload });

            const message = topicMock.publishMessage.getCall(0).args[0];
            const data = useAttributes ? body(message) : body(message).data;
            expect(data).to.eq(payload);
          });

          it(`should publish a request with ${JSON.stringify(payload)} as its body`, () => {
            client['publish']({ pattern: 'cmd', data: payload }, () => {});

            const message = topicMock.publishMessage.getCall(0).args[0];
            const data = useAttributes ? body(message) : body(message).data;
            expect(data).to.eq(payload);
          });
        }
      });
    }
  });

  describe('createIfNotExists', () => {
    it('should throw error', async () => {
      const create = sandbox.stub().rejects({ code: 7 });
      try {
        await client['createIfNotExists'](create);
      } catch (error) {
        expect(error).to.include({ code: 7 });
      }
      expect(create.called).to.be.true;
    });

    it('should skip error', async () => {
      const create = sandbox.stub().rejects({ code: ALREADY_EXISTS });
      await client['createIfNotExists'](create);
      expect(create.called).to.be.true;
    });
  });

  describe('status', () => {
    const record = (target: GCPubSubClient) => {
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
      client = getInstance({
        replyTopic: 'replyTopic',
        replySubscription: 'replySubscription',
      });
      sandbox.stub(client['logger'], 'error');
    });

    it('should be connected once connected, and disconnected after close()', async () => {
      const statuses = record(client);

      await client.connect();
      expect(statuses).to.eql(['connected']);

      await client.close();
      expect(statuses).to.eql(['connected', 'disconnected']);
    });

    it('should be disconnected when connect() fails', async () => {
      const statuses = record(client);
      subscriptionMock.create.rejects(new Error('denied'));

      await client.connect().catch(() => undefined);

      expect(statuses).to.eql(['disconnected']);
    });

    it('should be disconnected, and log it, when Pub/Sub closes the reply subscription', async () => {
      const statuses = record(client);
      await client.connect();

      closeEvent()();

      expect(statuses).to.eql(['connected', 'disconnected']);
      expect(
        (client['logger'].error as sinon.SinonStub).calledWithMatch(
          /no longer receives replies/,
        ),
      ).to.be.true;
    });

    it('should not log the reply subscription that close() closes', async () => {
      await client.connect();
      subscriptionMock.close.callsFake((callback: () => void) => {
        closeEvent()();
        callback();
      });

      await client.close();

      expect(
        (client['logger'].error as sinon.SinonStub).calledWithMatch(
          /no longer receives replies/,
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
      client = getInstance({
        replyTopic: 'replyTopic',
        replySubscription: 'replySubscription',
      });
    });

    it('should attach a listener added before connect() to the reply subscription', async () => {
      const listener = () => {};
      client.on('error', listener);
      expect(attached(listener)).to.eq(0);

      await client.connect();

      expect(attached(listener)).to.eq(1);
    });

    it('should attach a listener added once connected right away, and again after reconnecting', async () => {
      const listener = () => {};
      await client.connect();
      client.on('error', listener);
      expect(attached(listener)).to.eq(1);

      await client.close();
      await client.connect();

      expect(attached(listener)).to.eq(2);
    });

    it('should accept listeners without a reply subscription', async () => {
      client = getInstance({});
      const listener = () => {};

      client.on('error', listener);
      await client.connect();

      expect(attached(listener)).to.eq(0);
    });
  });

  function body(message: { data: Buffer }) {
    return JSON.parse(message.data.toString());
  }

  function getInstance(options: GCPubSubOptions): GCPubSubClient {
    const client = new GCPubSubClient(options);

    subscriptionMock = {
      create: sandbox.stub().resolves(),
      close: sandbox.stub().callsFake((callback) => callback()),
      on: sandbox.stub().returnsThis(),
      exists: sandbox.stub().resolves([true]),
      delete: sandbox.stub().resolves(),
    };

    topicMock = {
      create: sandbox.stub().resolves(),
      flush: sandbox.stub().callsFake((callback) => callback()),
      publishMessage: sandbox.stub().resolves(),
      resumePublishing: sandbox.stub(),
      exists: sandbox.stub().resolves([true]),
      delete: sandbox.stub().resolves(),
      subscription: sandbox.stub().returns(subscriptionMock),
    };

    pubsub = {
      topic: sandbox.stub().callsFake(() => topicMock),
      subscription: sandbox.stub().callsFake(() => subscriptionMock),
      close: sandbox.stub().callsFake((callback) => callback()),
      createSubscription: sandbox.stub().resolves([subscriptionMock]),
    };

    createClient = sandbox.stub(client, 'createClient').callsFake(() => pubsub);

    return client;
  }
});
