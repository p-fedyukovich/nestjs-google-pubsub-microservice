import { PubSub } from '@google-cloud/pubsub';
import { GCPubSubClient, GCPubSubServer } from '../../lib';

const CLIENT_CONFIG = {
  apiEndpoint: 'localhost:8681',
  projectId: 'microservice',
};

const SUBSCRIPTION_OPTIONS = {
  ackDeadlineSeconds: 42,
  retryPolicy: {
    minimumBackoff: { seconds: 15 },
    maximumBackoff: { seconds: 300 },
  },
};

describe('GC PubSub transport: subscription options', () => {
  let pubsub: PubSub;

  beforeAll(async () => {
    pubsub = new PubSub(CLIENT_CONFIG);
    // Options apply only when a subscription is created, so start from none
    for (const name of [
      'options_test_subscription',
      'options_test_reply_subscription',
    ]) {
      const subscription = pubsub.subscription(name);
      const [exists] = await subscription.exists();
      if (exists) {
        await subscription.delete();
      }
    }
  });

  afterAll(async () => {
    await pubsub.close();
  });

  it('should create the server subscription with the options', async () => {
    const server = new GCPubSubServer({
      client: CLIENT_CONFIG,
      topic: 'options_test_topic',
      subscription: 'options_test_subscription',
      subscriptionOptions: SUBSCRIPTION_OPTIONS,
    });

    await server.listen(() => {});
    try {
      const [metadata] = await pubsub
        .subscription('options_test_subscription')
        .getMetadata();
      expect(metadata.ackDeadlineSeconds).to.eq(42);
      expect(Number(metadata.retryPolicy.minimumBackoff.seconds)).to.eq(15);
      expect(Number(metadata.retryPolicy.maximumBackoff.seconds)).to.eq(300);
    } finally {
      await server.close();
    }
  });

  it('should create the client reply subscription with the options', async () => {
    const client = new GCPubSubClient({
      client: CLIENT_CONFIG,
      topic: 'options_test_topic',
      replyTopic: 'options_test_reply_topic',
      replySubscription: 'options_test_reply_subscription',
      replySubscriptionOptions: SUBSCRIPTION_OPTIONS,
    });

    await client.connect();
    try {
      const [metadata] = await pubsub
        .subscription('options_test_reply_subscription')
        .getMetadata();
      expect(metadata.ackDeadlineSeconds).to.eq(42);
      expect(Number(metadata.retryPolicy.minimumBackoff.seconds)).to.eq(15);
      expect(Number(metadata.retryPolicy.maximumBackoff.seconds)).to.eq(300);
    } finally {
      await client.close();
    }
  });
});
