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

/**
 * Options of both `GCPubSubServer` and `GCPubSubClient`.
 */
export interface GCPubSubCommonOptions {
  /** Options of the `PubSub` client */
  client?: ClientConfig;
  /**
   * Server: the topic its subscription is attached to. Client: the topic it
   * publishes to. Defaults to `'default_topic'`.
   */
  topic?: string;
  /** Options of the topics the transport publishes to */
  publisher?: PublishOptions;
  /** Options of the subscription the transport listens to */
  subscriber?: SubscriberOptions;
  /**
   * Server: if `false`, messages are not acknowledged automatically, and
   * handlers acknowledge them through `GCPubSubContext`. Defaults to `true`.
   * It has no effect on the client, which acknowledges every reply it
   * receives.
   */
  noAck?: boolean;
  /**
   * If `false`, topics and subscriptions are not created, only checked.
   * Defaults to `true`.
   */
  init?: boolean;
  /**
   * If `false`, topics and subscriptions are not checked, only used. Applies
   * only when `init` is `false`. Defaults to `true`.
   */
  checkExistence?: boolean;
  /**
   * Overrides `init` for the topic named in `topic` only. The reply topic and
   * the subscriptions still follow `init`.
   */
  topicInit?: boolean;
  /**
   * Overrides `checkExistence` for the topic named in `topic` only. Applies
   * only when `topicInit` is `false`.
   */
  topicCheckExistence?: boolean;
  /**
   * Prefix added to every topic and subscription name, except full resource
   * names (`projects/…`)
   */
  scopedEnvKey?: string | null;
  serializer?: Serializer;
  deserializer?: Deserializer;
}

/**
 * Options of `GCPubSubServer`.
 */
export interface GCPubSubServerOptions extends GCPubSubCommonOptions {
  /**
   * The subscription the server listens to. Defaults to
   * `'default_subscription'`.
   */
  subscription?: string;
  /**
   * Filter the subscription is created with. It has no effect on a
   * subscription that already exists.
   */
  subscriptionFilter?: string;
  /**
   * Settings the subscription is created with. They have no effect on a
   * subscription that already exists.
   */
  subscriptionOptions?: GCPubSubSubscriptionOptions;
  /**
   * If `true`, the subscription is created with message ordering enabled. It
   * has no effect on a subscription that already exists.
   */
  enableMessageOrdering?: boolean;
  /**
   * Milliseconds `close()` waits for the messages being handled. Defaults to
   * `10000`.
   */
  gracePeriod?: number;
  /**
   * Gives the pattern of a message that carries none, such as one published
   * by Cloud Storage, Eventarc or another non-Nest publisher. Return
   * `undefined` to leave the message unrouted.
   */
  getPattern?: (message: Message) => Exclude<MsPattern, RegExp> | undefined;
}

/**
 * Options of `GCPubSubClient`.
 */
export interface GCPubSubClientOptions extends GCPubSubCommonOptions {
  /** The topic servers publish responses to. Required for `send()`. */
  replyTopic?: string;
  /**
   * The subscription the client reads responses from. Required for
   * `send()`. Every client instance needs its own, or `ephemeralReplies`.
   */
  replySubscription?: string;
  /**
   * If `true`, every connection creates its own reply topic and
   * subscription, named after `replyTopic` and `replySubscription` with a
   * random suffix, and `close()` deletes them. It lets instances share one
   * configuration. `init` and `checkExistence` don't apply to them. Defaults
   * to `false`.
   */
  ephemeralReplies?: boolean;
  /** The same as `subscriptionFilter`, for the reply subscription */
  replySubscriptionFilter?: string;
  /** The same as `subscriptionOptions`, for the reply subscription */
  replySubscriptionOptions?: GCPubSubSubscriptionOptions;
  /**
   * If `true`, `pattern`, `id` and `replyTo` are sent in message attributes
   * instead of the body. Defaults to `false`.
   */
  useAttributes?: boolean;
  /**
   * Milliseconds a request sent with `send()` stays valid for. The client
   * fails the request with a `TimeoutError` if its whole response, every
   * value of a stream included, has not arrived by then, and a server that
   * receives it later drops it without running its handler. A
   * `GCPubSubRecord` timeout overrides it.
   */
  requestTimeout?: number;
}

/**
 * The options of both the server and the client, for one object that
 * configures both.
 */
export interface GCPubSubOptions
  extends GCPubSubServerOptions, GCPubSubClientOptions {}
