import { PubSub, Subscription, Topic } from '@google-cloud/pubsub';
import { GC_PUBSUB_TIMEOUT_ATTRIBUTE } from './gc-pubsub.constants';
import { GCPubSubRecord } from './gc-pubsub.record';

/**
 * Prepends the scopedEnvKey to a topic or subscription name. A full resource
 * name (projects/<project>/topics/<name>) names one exact resource, often in
 * a project the developer does not own, so it is used as it is.
 */
export function scopeName(
  scopedEnvKey: string | null | undefined,
  name: string,
): string {
  if (!scopedEnvKey || name.startsWith('projects/')) {
    return name;
  }
  return `${scopedEnvKey}${name}`;
}

export async function closeSubscription(
  subscription: Subscription | null,
): Promise<void> {
  if (!subscription) {
    return;
  }

  return new Promise((resolve) => {
    subscription.close(() => resolve());
  });
}

export async function closePubSub(pubsub: PubSub | null): Promise<void> {
  if (!pubsub) {
    return;
  }

  return new Promise((resolve) => {
    pubsub.close(() => resolve());
  });
}

export async function flushTopic(topic: Topic | null): Promise<void> {
  if (!topic) {
    return;
  }

  return new Promise((resolve) => {
    topic.flush(() => resolve());
  });
}

// The server reads these attributes to route a message, to reply to it and to
// drop it once it has expired, so a record can't set them
const RESERVED_ATTRIBUTES = [
  'pattern',
  'id',
  'replyTo',
  GC_PUBSUB_TIMEOUT_ATTRIBUTE,
];

export interface UnwrappedRecord {
  data: any;
  attributes: Record<string, string>;
  orderingKey?: string;
  timeout?: number;
}

/**
 * Splits the data passed to `send()` or `emit()` into the payload and the
 * Pub/Sub message options, when it is a `GCPubSubRecord`.
 */
export function unwrapRecord(data: any): UnwrappedRecord {
  if (!(data instanceof GCPubSubRecord)) {
    return { data, attributes: {} };
  }

  const attributes = { ...data.options?.attributes };
  const reserved = Object.keys(attributes).filter((key) =>
    RESERVED_ATTRIBUTES.includes(key),
  );
  if (reserved.length) {
    throw new Error(
      `GCPubSubRecord attributes ${reserved.map((key) => `"${key}"`).join(', ')} are reserved by the transport`,
    );
  }

  return {
    data: data.data,
    attributes,
    orderingKey: data.options?.orderingKey,
    timeout: normalizeTimeout(data.options?.timeout, 'GCPubSubRecord timeout'),
  };
}

/**
 * Checks a timeout given in the options and rounds it up to whole
 * milliseconds, as it is sent in a message attribute.
 */
export function normalizeTimeout(
  timeout: number | undefined,
  name: string,
): number | undefined {
  if (timeout === undefined || timeout === null) {
    return undefined;
  }
  if (typeof timeout !== 'number' || !(timeout > 0) || timeout === Infinity) {
    throw new Error(
      `${name} must be a positive number of milliseconds, got ${String(timeout)}`,
    );
  }
  return Math.ceil(timeout);
}
