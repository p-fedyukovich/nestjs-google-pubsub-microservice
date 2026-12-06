import { PubSub } from '@google-cloud/pubsub';
import { GCPubSubServer } from '../../lib';

const CLIENT_CONFIG = {
  apiEndpoint: 'localhost:8681',
  projectId: 'microservice',
};

const TOPIC = 'topic_init_test_topic';
const SUBSCRIPTION = 'topic_init_test_subscription';
const MISSING_TOPIC = 'topic_init_missing_topic';

async function waitFor(condition: () => boolean, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (!condition() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe('GC PubSub transport: topic provisioning', () => {
  let pubsub: PubSub;

  beforeAll(async () => {
    pubsub = new PubSub(CLIENT_CONFIG);

    const subscription = pubsub.subscription(SUBSCRIPTION);
    const [subscriptionExists] = await subscription.exists();
    if (subscriptionExists) {
      await subscription.delete();
    }

    // The topic belongs to someone else: it exists before the server starts
    const topic = pubsub.topic(TOPIC);
    const [topicExists] = await topic.exists();
    if (!topicExists) {
      await topic.create();
    }

    const missingTopic = pubsub.topic(MISSING_TOPIC);
    const [missingTopicExists] = await missingTopic.exists();
    if (missingTopicExists) {
      await missingTopic.delete();
    }
  });

  afterAll(async () => {
    await pubsub.close();
  });

  it('should create only the subscription and receive events when topicInit and topicCheckExistence are false', async () => {
    const received: unknown[] = [];
    const server = new GCPubSubServer({
      client: CLIENT_CONFIG,
      topic: TOPIC,
      subscription: SUBSCRIPTION,
      topicInit: false,
      topicCheckExistence: false,
    });
    server.addHandler(
      'topic_init_event',
      async (data: unknown) => {
        received.push(data);
      },
      true,
    );

    await server.listen(() => {});
    try {
      const [subscriptionExists] = await pubsub
        .subscription(SUBSCRIPTION)
        .exists();
      expect(subscriptionExists).to.be.true;

      await pubsub.topic(TOPIC).publishMessage({
        json: { pattern: 'topic_init_event', data: { value: 42 } },
      });
      await waitFor(() => received.length > 0);

      expect(received).to.eql([{ value: 42 }]);
    } finally {
      await server.close();
    }
  });

  it('should not start when topicInit is false and the topic does not exist', async () => {
    const server = new GCPubSubServer({
      client: CLIENT_CONFIG,
      topic: MISSING_TOPIC,
      subscription: 'topic_init_missing_subscription',
      topicInit: false,
    });

    let error: Error | undefined;
    try {
      await server.listen(() => {});
    } catch (err) {
      error = err as Error;
    } finally {
      await server.close();
    }

    expect(error?.message).to.contain(`topic ${MISSING_TOPIC} does not exist`);
    const [topicExists] = await pubsub.topic(MISSING_TOPIC).exists();
    expect(topicExists).to.be.false;
  });
});
