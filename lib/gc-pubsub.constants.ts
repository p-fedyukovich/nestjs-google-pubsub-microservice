export const GC_PUBSUB_DEFAULT_TOPIC = 'default_topic';
export const GC_PUBSUB_DEFAULT_SUBSCRIPTION = 'default_subscription';
export const GC_PUBSUB_DEFAULT_PUBLISHER_CONFIG = {};
export const GC_PUBSUB_DEFAULT_SUBSCRIBER_CONFIG = {};
export const GC_PUBSUB_DEFAULT_CLIENT_CONFIG = {};
export const GC_PUBSUB_DEFAULT_NO_ACK = true;
export const GC_PUBSUB_DEFAULT_INIT = true;
export const GC_PUBSUB_DEFAULT_CHECK_EXISTENCE = true;
export const GC_PUBSUB_DEFAULT_USE_ATTRIBUTES = false;
export const GC_PUBSUB_DEFAULT_EPHEMERAL_REPLIES = false;
export const ALREADY_EXISTS = 6;
export const NOT_FOUND = 5;
/**
 * Settings an ephemeral reply subscription is created with, unless
 * `replySubscriptionOptions` sets them. Left behind by an instance that did
 * not close, it expires after a day without a subscriber. Pub/Sub requires the
 * expiration to be at least the message retention, which defaults to 7 days.
 */
export const GC_PUBSUB_EPHEMERAL_REPLY_SUBSCRIPTION_OPTIONS = {
  messageRetentionDuration: { seconds: 60 * 60 },
  expirationPolicy: { ttl: { seconds: 24 * 60 * 60 } },
};
/**
 * Reply attribute identifying the replies one server sends to one request. A
 * request that several servers answer (one per subscription) gets a stream
 * of replies from each.
 */
export const GC_PUBSUB_REPLY_STREAM_ATTRIBUTE = 'stream';
/**
 * Reply attribute holding the position of a reply in its stream (0, 1, 2, …),
 * so that the client can emit the replies in order
 */
export const GC_PUBSUB_REPLY_SEQUENCE_ATTRIBUTE = 'seq';
/**
 * Message attribute holding the time in milliseconds, counted from when
 * Pub/Sub received the message, after which the server no longer handles it
 */
export const GC_PUBSUB_TIMEOUT_ATTRIBUTE = 'timeout';
