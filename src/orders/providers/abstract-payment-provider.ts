import { BankDetails } from '../models/bank-details.interface';
import { CreateBankTransferRequest } from '../models/create-bank-transfer-request.interface';
import { PaymentVerificationResult } from '../models/payment-verification-result.interface';
import { PaymentWebhookEvent } from '../models/payment-webhook-event.interface';

export abstract class AbstractPaymentProvider {
  abstract readonly providerName: string;

  /**
   * Generate bank details for receiving payment
   */
  abstract generateBankDetails(
    request: CreateBankTransferRequest,
  ): Promise<BankDetails>;

  /**
   * Verify payment status using reference
   */
  abstract verifyPayment(reference: string): Promise<PaymentVerificationResult>;

  /**
   * Check that a webhook really came from the provider.
   * @param rawBody the exact bytes received
   * @param headers lower-cased request headers
   */
  abstract verifyWebhookSignature(
    rawBody: Buffer | string,
    headers: Record<string, string | string[] | undefined>,
  ): boolean;

  /**
   * Normalise a webhook payload. Returns null for events we don't handle.
   */
  abstract parseWebhookEvent(payload: any): PaymentWebhookEvent | null;

  /**
   * Get supported currencies
   */
  abstract getSupportedCurrencies(): string[];

  /**
   * Check if provider is available/configured
   */
  abstract isAvailable(): boolean;

  /**
   * Get provider-specific configuration requirements
   */
  abstract getConfigRequirements(): string[];

  /**
   * Providers that need an email get a stable placeholder built from the
   * customer's phone number when the customer has none.
   */
  protected customerEmail(
    request: CreateBankTransferRequest,
    domain: string,
  ): string {
    if (request.customerEmail) return request.customerEmail;
    const digits = request.customerPhone.replace(/\D/g, '') || 'customer';

    return `${digits}@${domain}`;
  }

  protected header(
    headers: Record<string, string | string[] | undefined>,
    name: string,
  ): string | undefined {
    const value = headers[name.toLowerCase()];

    return Array.isArray(value) ? value[0] : value;
  }
}
