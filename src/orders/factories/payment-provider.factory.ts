import { ConfigService } from '@nestjs/config';

import { PaymentProvider } from '../enums/payment-provider.enum';
import { AbstractPaymentProvider } from '../providers/abstract-payment-provider';
import { FlutterwaveProvider } from '../providers/flutterwave-provider';
import { MockPaymentProvider } from '../providers/mock-payment-provider';
import { PaystackProvider } from '../providers/paystack-provider';

/** The provider used to collect new payments */
export const PAYMENT_PROVIDER_TOKEN = 'PAYMENT_PROVIDER';
/** Every provider, so webhooks / re-verification reach the one that issued a payment */
export const PAYMENT_PROVIDERS_TOKEN = 'PAYMENT_PROVIDERS';

export const paymentProvidersFactory = {
  provide: PAYMENT_PROVIDERS_TOKEN,
  useFactory: (
    paystack: PaystackProvider,
    flutterwave: FlutterwaveProvider,
    mock: MockPaymentProvider,
  ): AbstractPaymentProvider[] => [paystack, flutterwave, mock],
  inject: [PaystackProvider, FlutterwaveProvider, MockPaymentProvider],
};

export const paymentProviderFactory = {
  provide: PAYMENT_PROVIDER_TOKEN,
  useFactory: (
    configService: ConfigService,
    providers: AbstractPaymentProvider[],
  ): AbstractPaymentProvider => {
    const name =
      configService.get<PaymentProvider>('DEFAULT_PAYMENT_PROVIDER') ||
      PaymentProvider.PAYSTACK;
    const provider = providers.find((p) => p.providerName === name);

    if (!provider) {
      throw new Error(`Unsupported payment provider: ${name}`);
    }
    return provider;
  },
  inject: [ConfigService, PAYMENT_PROVIDERS_TOKEN],
};
