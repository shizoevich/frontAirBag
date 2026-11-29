/**
 * AD-101: окно оплаты и уведомления о созданном заказе — на языке сайта.
 * Рендер с настоящими файлами переводов, а не с заглушкой `key => key`:
 * так тест ловит и пропущенный ключ, и текст, вписанный прямо в разметку.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import uk from '../../messages/uk.json';
import ru from '../../messages/ru.json';
import en from '../../messages/en.json';

vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: 'uk' }),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('react-redux', () => ({ useDispatch: () => vi.fn() }));
vi.mock('@/utils/toast', () => ({ notifyError: vi.fn(), notifyInfo: vi.fn(), notifySuccess: vi.fn() }));
vi.mock('@/redux/features/cartSlice', () => ({ clearCart: () => ({ type: 'cart/clear' }) }));
vi.mock('@/redux/features/paymentsApi', () => ({
  useGetPaymentConfigQuery: () => ({ data: { mode: 'live' } }),
}));
vi.mock('@/redux/features/ordersApi', () => ({
  useGetOrderByIdQuery: () => ({ data: { is_paid: false, last_payment_status: '' } }),
}));
vi.mock('@/utils/telegram', () => ({ openExternalLink: vi.fn() }));

const PaymentModal = (await import('@/components/checkout/payment-modal')).default;

const MESSAGES = { uk, ru, en };

const renderModal = (locale, props = {}) =>
  render(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]}>
      <PaymentModal isOpen orderId={5} onClose={() => {}} title="T" {...props} />
    </NextIntlClientProvider>
  );

describe('PaymentModal: тексты на языке сайта (AD-101)', () => {
  it.each([
    ['uk', 'Відкрити в новій вкладці', 'Закрити', 'Вікно оплати Monobank'],
    ['ru', 'Открыть в новой вкладке', 'Закрыть', 'Окно оплаты Monobank'],
    ['en', 'Open in new tab', 'Close', 'Monobank payment iframe'],
  ])('%s: кнопки, крестик и iframe', (locale, openTab, close, iframeTitle) => {
    renderModal(locale, { iframeUrl: 'https://pay.monobank.ua/x' });

    expect(screen.getByText(openTab)).toBeInTheDocument();
    expect(screen.getByText(close)).toBeInTheDocument();
    expect(screen.getByLabelText(close)).toBeInTheDocument();
    expect(document.querySelector('iframe')?.getAttribute('title')).toBe(iframeTitle);
  });

  it.each([
    ['uk', 'Завантаження оплати…'],
    ['ru', 'Загрузка оплаты…'],
    ['en', 'Loading payment…'],
  ])('%s: ожидание ссылки на оплату', (locale, loading) => {
    renderModal(locale);
    expect(screen.getByText(loading)).toBeInTheDocument();
  });
});

describe('Ключи AD-101 есть во всех локалях', () => {
  const KEYS = {
    Checkout: ['order_created', 'order_created_go_to_payment', 'payment_doc_upload_failed', 'monobank_payment_iframe_title'],
    Payments: ['loading_payment', 'open_in_new_tab', 'close'],
  };

  it.each(Object.keys(MESSAGES))('%s', (locale) => {
    for (const [ns, keys] of Object.entries(KEYS)) {
      for (const key of keys) {
        expect(MESSAGES[locale][ns]?.[key], `${locale}.${ns}.${key}`).toEqual(expect.any(String));
      }
    }
    expect(MESSAGES[locale].Checkout.payment_doc_upload_failed).toContain('{orderId}');
  });
});
