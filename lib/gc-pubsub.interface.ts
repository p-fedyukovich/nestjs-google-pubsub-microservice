import {
  ClientConfig,
  CreateSubscriptionOptions,
  Message,
  PublishOptions,
  SubscriberOptions,
} from '@google-cloud/pubsub';
import { Deserializer, MsPattern, Serializer } from '@nestjs/microservices';

/**
 * Settings a subscription is created with, such as a dead-letter policy, a
 * retry policy or the ack deadline. The topic and the name come from the
 * transport options, and flow control from `subscriber`.
 */
export type GCPubSubSubscriptionOptions = Omit<
  CreateSubscriptionOptions,
  'name' | 'topic' | 'flowControl'
>;

export interface GCPubSubOptions {
  client?: ClientConfig;
  topic?: string;
  replyTopic?: string;
  subscription?: string;
  replySubscription?: string;
  subscriptionFilter?: string;
  replySubscriptionFilter?: string;
  subscriptionOptions?: GCPubSubSubscriptionOptions;
  replySubscriptionOptions?: GCPubSubSubscriptionOptions;
  enableMessageOrdering?: boolean;
  noAck?: boolean;
  init?: boolean;
  useAttributes?: boolean;
  checkExistence?: boolean;
  topicInit?: boolean;
  topicCheckExistence?: boolean;
  scopedEnvKey?: string | null;
  publisher?: PublishOptions;
  subscriber?: SubscriberOptions;
  serializer?: Serializer;
  deserializer?: Deserializer;
  gracePeriod?: number;
  /**
   * Milliseconds a request sent with `send()` stays valid for. The client
   * fails the request with a `TimeoutError` once it has waited that long for
   * the reply, and a server that receives it later drops it without running
   * its handler. A `GCPubSubRecord` timeout overrides it.
   */
  requestTimeout?: number;
  /**
   * Gives the pattern of a message that carries none, such as one published
   * by Cloud Storage, Eventarc or another non-Nest publisher. Return
   * `undefined` to leave the message unrouted.
   */
  getPattern?: (message: Message) => Exclude<MsPattern, RegExp> | undefined;
}
