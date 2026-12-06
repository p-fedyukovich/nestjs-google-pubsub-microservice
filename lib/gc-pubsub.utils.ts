import { PubSub, Subscription, Topic } from '@google-cloud/pubsub';
import { LoggerService } from '@nestjs/common';
import {
  ALREADY_EXISTS,
  GC_PUBSUB_TIMEOUT_ATTRIBUTE,
  NOT_FOUND,
} from './gc-pubsub.constants';
import { GCPubSubSubscriptionOptions } from './gc-pubsub.interface';
import { GCPubSubRecord } from './gc-pubsub.record';

type ErrorLogger = Pick<LoggerService, 'error'>;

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

/**
 * Creates a topic or subscription. One that exists already counts as
 * created.
 */
export async function createIfNotExists(
  create: () => Promise<unknown>,
): Promise<void> {
  try {
    await create();
  } catch (error: any) {
    if (error.code !== ALREADY_EXISTS) {
      throw error;
    }
  }
}

/**
 * Creates a subscription. Only `PubSub.createSubscription` applies settings
 * such as a filter, so it is used when there are any.
 */
export function createSubscription(
  pubsub: PubSub,
  subscription: Subscription,
  topicName: string,
  subscriptionName: string,
  options: GCPubSubSubscriptionOptions,
): Promise<unknown> {
  return Object.keys(options).length
    ? pubsub.createSubscription(topicName, subscriptionName, options)
    : subscription.create();
}

/**
 * Makes a topic or subscription ready to use, as the `init` and
 * `checkExistence` options ask: creates it, checks that it exists, or
 * neither. Resolves to `false` only when it was checked and does not exist.
 */
export async function ensureResource(
  resource: Pick<Topic | Subscription, 'exists'>,
  create: () => Promise<unknown>,
  { init, checkExistence }: { init: boolean; checkExistence: boolean },
): Promise<boolean> {
  if (init) {
    await create();
    return true;
  }
  if (checkExistence) {
    const [exists] = await resource.exists();
    return exists;
  }
  return true;
}

/**
 * Runs a callback-style close or flush. An error is logged rather than
 * thrown, so that the close() calling it still releases everything else.
 */
function settle(
  action: string,
  logger: ErrorLogger,
  run: (callback: (err?: Error | null) => void) => void,
): Promise<void> {
  return new Promise((resolve) => {
    run((err) => {
      if (err) {
        logger.error(`Could not ${action}: ${err.message}`, err.stack);
      }
      resolve();
    });
  });
}

/**
 * Deletes a topic or subscription. One that does not exist counts as
 * deleted, and another error is logged rather than thrown, as in the close
 * helpers below.
 */
export async function deleteResource(
  resource: Pick<Topic | Subscription, 'delete' | 'name'>,
  logger: ErrorLogger,
): Promise<void> {
  try {
    await resource.delete();
  } catch (error: any) {
    if (error?.code !== NOT_FOUND) {
      logger.error(
        `Could not delete ${resource.name}: ${error?.message}`,
        error?.stack,
      );
    }
  }
}

export async function closeSubscription(
  subscription: Subscription | null,
  logger: ErrorLogger,
): Promise<void> {
  if (!subscription) {
    return;
  }

  return settle(`close subscription ${subscription.name}`, logger, (callback) =>
    subscription.close(callback),
  );
}

export async function closePubSub(
  pubsub: PubSub | null,
  logger: ErrorLogger,
): Promise<void> {
  if (!pubsub) {
    return;
  }

  return settle('close the PubSub client', logger, (callback) =>
    pubsub.close(callback),
  );
}

export async function flushTopic(
  topic: Topic | null,
  logger: ErrorLogger,
): Promise<void> {
  if (!topic) {
    return;
  }

  return settle(`flush topic ${topic.name}`, logger, (callback) =>
    topic.flush(callback),
  );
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
