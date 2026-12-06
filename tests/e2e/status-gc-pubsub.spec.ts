import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PubSub } from '@google-cloud/pubsub';
import { GCPubSubServer, GCPubSubStatus } from '../../lib';

const CLIENT_CONFIG = {
  apiEndpoint: 'localhost:8681',
  projectId: 'microservice',
};

async function waitFor(condition: () => boolean, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (!condition() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe('GC PubSub transport: status', () => {
  let app: INestApplication;
  let strategy: GCPubSubServer;
  let statuses: string[];

  beforeEach(async () => {
    const module = await Test.createTestingModule({}).compile();
    app = module.createNestApplication();

    strategy = new GCPubSubServer({
      client: CLIENT_CONFIG,
      topic: 'status_test_topic',
      subscription: 'status_test_subscription',
    });
    statuses = [];
    strategy.status.subscribe((status) => statuses.push(status));

    app.connectMicroservice({ strategy });
    await app.startAllMicroservices();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('should be connected once listening, and disconnected once closed', async () => {
    expect(statuses).to.eql([GCPubSubStatus.CONNECTED]);

    await app.close();

    expect(statuses).to.eql([
      GCPubSubStatus.CONNECTED,
      GCPubSubStatus.DISCONNECTED,
    ]);
  });

  it('should be disconnected when its subscription is deleted', async () => {
    const admin = new PubSub(CLIENT_CONFIG);
    try {
      await admin.subscription('status_test_subscription').delete();
    } finally {
      await admin.close();
    }

    await waitFor(() => statuses.includes(GCPubSubStatus.DISCONNECTED));

    expect(statuses).to.eql([
      GCPubSubStatus.CONNECTED,
      GCPubSubStatus.DISCONNECTED,
    ]);
  }, 20000);
});
