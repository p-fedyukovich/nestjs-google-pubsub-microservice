export interface GCPubSubRecordOptions {
  /**
   * Pub/Sub message attributes, sent along with the transport's own ones.
   * Values must be strings.
   */
  attributes?: Record<string, string>;
  /**
   * Pub/Sub ordering key. Messages with the same key are delivered in the
   * order they were published when the subscription has message ordering
   * enabled.
   */
  orderingKey?: string;
}

/**
 * Wraps the data passed to `ClientProxy.send()` or `emit()` to publish it
 * with Pub/Sub message attributes or an ordering key. The handler receives
 * `data` only.
 */
export class GCPubSubRecord<TData = any> {
  constructor(
    public readonly data: TData,
    public options?: GCPubSubRecordOptions,
  ) {}
}

export class GCPubSubRecordBuilder<TData> {
  private options?: GCPubSubRecordOptions;

  constructor(private data?: TData) {}

  public setOptions(options: GCPubSubRecordOptions): this {
    this.options = { ...this.options, ...options };
    return this;
  }

  public setData(data: TData): this {
    this.data = data;
    return this;
  }

  public build(): GCPubSubRecord<TData> {
    return new GCPubSubRecord(this.data, this.options);
  }
}
