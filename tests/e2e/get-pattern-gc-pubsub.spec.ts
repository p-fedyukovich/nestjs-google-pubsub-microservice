import { PubSub } from '@google-cloud/pubsub';
import { GCPubSubContext, GCPubSubServer } from '../../lib';

const CLIENT_CONFIG = {
  apiEndpoint: 'localhost:8681',
  projectId: 'microservice',
};

const TOPIC = 'get_pattern_test_topic';

async function waitFor(condition: () => boolean, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (!condition() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe('GC PubSub transport: messages from non-Nest publishers', () => {
  let pubsub: PubSub;
  let server: GCPubSubServer;
  const received: Array<{ pattern: string; data: unknown }> = [];

  const record = async (data: unknown, context: GCPubSubContext) => {
    received.push({
      pattern: context.getPattern(),
      data: Buffer.isBuffer(data) ? `buffer:${data.length}` : data,
    });
  };

  beforeAll(async () => {
    pubsub = new PubSub(CLIENT_CONFIG);
    server = new GCPubSubServer({
      client: CLIENT_CONFIG,
      topic: TOPIC,
      subscription: 'get_pattern_test_subscription',
      // Cloud Storage puts the event type in an attribute
      getPattern: (message) => message.attributes.eventType,
    });
    server.addHandler('OBJECT_FINALIZE', record, true);
    server.addHandler('OBJECT_DELETE', record, true);
    await server.listen(() => {});
  });

  afterAll(async () => {
    await server.close();
    await pubsub.close();
  });

  beforeEach(() => {
    received.length = 0;
  });

  it('should route a JSON message by the pattern getPattern gives it', async () => {
    await pubsub.topic(TOPIC).publishMessage({
      json: { bucket: 'b', name: 'file.txt' },
      attributes: { eventType: 'OBJECT_FINALIZE' },
    });
    await waitFor(() => received.length > 0);

    expect(received).to.eql([
      {
        pattern: 'OBJECT_FINALIZE',
        data: { bucket: 'b', name: 'file.txt' },
      },
    ]);
  });

  it('should route a message with an empty body', async () => {
    await pubsub.topic(TOPIC).publishMessage({
      data: Buffer.alloc(0),
      attributes: { eventType: 'OBJECT_DELETE', objectId: 'file.txt' },
    });
    await waitFor(() => received.length > 0);

    expect(received).to.eql([{ pattern: 'OBJECT_DELETE', data: 'buffer:0' }]);
  });

  it('should handle a CloudEvent body as an event', async () => {
    const cloudEvent = {
      specversion: '1.0',
      id: 'event-1',
      source: '//storage.googleapis.com/projects/_/buckets/b',
      type: 'google.cloud.storage.object.v1.finalized',
      data: { name: 'file.txt' },
    };
    await pubsub.topic(TOPIC).publishMessage({
      json: cloudEvent,
      attributes: { eventType: 'OBJECT_FINALIZE' },
    });
    await waitFor(() => received.length > 0);

    expect(received).to.eql([{ pattern: 'OBJECT_FINALIZE', data: cloudEvent }]);
  });
});
