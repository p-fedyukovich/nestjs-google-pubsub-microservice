/**
 * The statuses `GCPubSubServer` and `GCPubSubClient` emit through their
 * `status` observable.
 */
export enum GCPubSubStatus {
  /**
   * Server: it listens to its subscription. Client: its topic, and its reply
   * subscription if it has one, are ready.
   */
  CONNECTED = 'connected',
  /**
   * It was closed, it failed to listen or connect, or its subscription was
   * closed by `@google-cloud/pubsub` after an error it doesn't retry, such
   * as the subscription being deleted. Then the server receives no more
   * messages, or the client no more replies, until it listens or connects
   * again.
   */
  DISCONNECTED = 'disconnected',
}
