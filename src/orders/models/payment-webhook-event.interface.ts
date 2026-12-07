/**
 * A provider webhook normalised into the shape the app cares about.
 */
export interface PaymentWebhookEvent {
  /** Unique id of the event, used for idempotency */
  eventId: string;
  /** Provider event name, e.g. "charge.success" */
  eventType: string;
  /** Our reference (the one we sent when creating the charge) */
  reference: string;
  isSuccessful: boolean;
  /** Amount in major currency units (naira) */
  amount: number;
  currency: string;
  transactionId?: string;
  paidAt?: Date;
}
