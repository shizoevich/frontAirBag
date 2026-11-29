'use client';
import React from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { notifyError, notifyInfo, notifySuccess } from '@/utils/toast';
import { useDispatch } from 'react-redux';
import { clearCart } from '@/redux/features/cartSlice';
import { useGetOrderByIdQuery } from '@/redux/features/ordersApi';
import { useGetPaymentConfigQuery } from '@/redux/features/paymentsApi';
import { openExternalLink } from '@/utils/telegram';

const PaymentModal = ({
  isOpen,
  onClose,
  iframeUrl,
  orderId: orderIdProp,
  title,
  onPaymentResult,
  // Мини-апп: страница Monobank открыта снаружи, здесь — ожидание с опросом заказа
  external = false,
}) => {
  const router = useRouter();
  const { locale } = useParams();
  const t = useTranslations('Payments');
  const tc = useTranslations('Checkout');
  const dispatch = useDispatch();
  const handledSuccessRef = React.useRef(false);
  const hasConfirmedRef = React.useRef(false);
  const { data: orderData } = useGetOrderByIdQuery(orderIdProp, {
    skip: !isOpen || !orderIdProp,
    pollingInterval: isOpen && orderIdProp ? 5000 : 0,
    refetchOnFocus: true,
  });
  const [handledFailure, setHandledFailure] = React.useState(false);
  const { data: paymentConfig } = useGetPaymentConfigQuery();
  const isTestMode = paymentConfig?.mode === 'test';

  const handlePaymentSuccess = React.useCallback(
    (orderId) => {
      if (handledSuccessRef.current) return;
      handledSuccessRef.current = true;
      notifySuccess(t('payment_success'));
      // Статус заказа отсюда не трогаем. Оплату подтверждает вебхук monobank
      // (mark_order_as_paid): он ставит is_paid, пишет PAYMENT_CONFIRMED и
      // синхронизирует предоплатный заказ с RemOnline. PATCH из браузера гонялся
      // с вебхуком и, выигрывая гонку, отменял эту синхронизацию. А is_completed
      // означает «работа по заказу окончена» — это решают RemOnline, админ или
      // статус Новой Почты, но не факт оплаты.
      dispatch(clearCart());
      onClose?.();
      router.push(`/${locale}/order-success?payment=paid`);
    },
    [dispatch, locale, onClose, router, t]
  );

  const resolveFailureMessage = React.useCallback(
    ({ errCode, reason }) => {
      const code = errCode ? String(errCode) : null;
      if (code) {
        // Known provider error codes (monobank)
        const key = `err_${code}`;
        // next-intl exposes `t.has()` in this project, but it may not exist everywhere.
        const hasKey = typeof t?.has === 'function' ? t.has(key) : false;
        if (hasKey) return t(key);
      }

      if (reason) return t('payment_failed_with_reason', { reason: String(reason) });
      return t('payment_failed');
    },
    [t]
  );

  // Handle provider redirects inside the iframe by listening for postMessage from
  // [`PaymentRedirectPage()`](src/app/[locale]/payment-redirect/page.jsx:1).
  React.useEffect(() => {
    if (!isOpen) return;
    if (typeof window === 'undefined') return;

    const onMessage = (event) => {
      // Only accept same-origin messages
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || data.type !== 'monobank-payment-result') return;

      const result = String(data.result || 'unknown').toLowerCase();
      const reason = data.reason ? String(data.reason) : null;
      const errCode = data.errCode ? String(data.errCode) : null;
      const orderId = data.orderId ? String(data.orderId) : (orderIdProp ? String(orderIdProp) : null);

      onPaymentResult?.({ result, reason, errCode, orderId });

      if (result === 'success') {
        handlePaymentSuccess(orderId);
        return;
      }

      if (result === 'failed') {
        notifyError(resolveFailureMessage({ errCode, reason }));
        const qs = new URLSearchParams();
        if (orderId) qs.set('orderId', String(orderId));
        if (errCode) qs.set('errCode', String(errCode));
        if (reason) qs.set('reason', String(reason));
        onClose?.();
        router.push(`/${locale}/payment-error${qs.toString() ? `?${qs.toString()}` : ''}`);
        return;
      }

      notifyInfo(t('payment_status_unknown'));
      onClose?.();
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [dispatch, isOpen, locale, onClose, onPaymentResult, resolveFailureMessage, router, t]);

  React.useEffect(() => {
    if (!isOpen) return;
    if (hasConfirmedRef.current) return;
    if (!orderData?.is_paid) return;
    hasConfirmedRef.current = true;
    handlePaymentSuccess(orderIdProp ? String(orderIdProp) : null);
  }, [handlePaymentSuccess, isOpen, orderData?.is_paid, orderIdProp]);

  React.useEffect(() => {
    if (!isOpen) return;
    if (handledFailure) return;

    const status = String(orderData?.last_payment_status || '').toLowerCase();
    if (!status) return;
    if (!['failure', 'failed', 'canceled', 'cancelled', 'expired', 'error'].includes(status)) return;

    const errCode = orderData?.last_payment_failure_code
      ? String(orderData.last_payment_failure_code)
      : null;
    const reason = orderData?.last_payment_failure_reason
      ? String(orderData.last_payment_failure_reason)
      : null;
    const orderId = orderIdProp ? String(orderIdProp) : null;

    setHandledFailure(true);
    notifyError(resolveFailureMessage({ errCode, reason }));

    const qs = new URLSearchParams();
    if (orderId) qs.set('orderId', orderId);
    if (errCode) qs.set('errCode', errCode);
    if (reason) qs.set('reason', reason);

    onClose?.();
    router.push(`/${locale}/payment-error${qs.toString() ? `?${qs.toString()}` : ''}`);
  }, [
    handledFailure,
    isOpen,
    locale,
    onClose,
    orderData?.last_payment_failure_code,
    orderData?.last_payment_failure_reason,
    orderData?.last_payment_status,
    orderIdProp,
    resolveFailureMessage,
    router,
  ]);

  React.useEffect(() => {
    if (!isOpen) return;
    setHandledFailure(false);
  }, [isOpen, orderIdProp]);

  React.useEffect(() => {
    if (!isOpen) return;
    const storageKey = orderIdProp ? `paymentResult:${orderIdProp}` : 'paymentResult:last';
    const stored = localStorage.getItem(storageKey);
    if (!stored) return;
    try {
      const payload = JSON.parse(stored);
      if (payload?.result === 'success') {
        hasConfirmedRef.current = true;
        handlePaymentSuccess(orderIdProp ? String(orderIdProp) : null);
      }
    } catch {
      // ignore
    } finally {
      localStorage.removeItem(storageKey);
    }
  }, [handlePaymentSuccess, isOpen, orderIdProp]);

  // Prevent background scroll when modal is open.
  React.useEffect(() => {
    if (!isOpen) return;
    if (typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Allow closing modal with Escape.
  React.useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        // Click outside closes modal
        if (e.target === e.currentTarget) onClose?.();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(0,0,0,0.35)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          width: 'min(980px, calc(100vw - 32px))',
          maxHeight: 'calc(100vh - 32px)',
          background: '#fff',
          borderRadius: 12,
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
          display: 'grid',
          gridTemplateRows: 'auto 1fr auto',
        }}
      >
        <div
          style={{
            padding: '12px 16px',
            borderBottom: '1px solid rgba(0,0,0,0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontWeight: 600 }}>{title}</div>
            {isTestMode && (
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#92400e',
                  background: '#fef3c7',
                  border: '1px solid #f59e0b',
                  borderRadius: 999,
                  padding: '3px 10px',
                  whiteSpace: 'nowrap',
                }}
              >
                🧪 {t('test_mode_badge')}
              </span>
            )}
          </div>
          <button
            type="button"
            className="tp-btn tp-btn-border"
            onClick={onClose}
            aria-label={t('close')}
            style={{ padding: '6px 10px' }}
          >
            ✕
          </button>
        </div>

        <div style={{ background: '#fff' }}>
          {external ? (
            <div data-testid="payment-waiting" style={{ padding: '28px 20px', textAlign: 'center', display: 'grid', gap: 12 }}>
              <div style={{ fontSize: 40 }}>⏳</div>
              <h4 style={{ margin: 0 }}>{t('webapp_waiting_title')}</h4>
              <p style={{ margin: 0, color: '#55585b' }}>{t('webapp_waiting_text')}</p>
              {iframeUrl && (
                <button type="button" className="tp-btn" onClick={() => openExternalLink(iframeUrl)}>
                  {t('webapp_open_payment_again')}
                </button>
              )}
            </div>
          ) : iframeUrl ? (
            <iframe
              title={tc('monobank_payment_iframe_title')}
              src={iframeUrl}
              allow="payment *"
              style={{
                border: 'none',
                width: '100%',
                height: 'min(78vh, 720px)',
                display: 'block',
              }}
            />
          ) : (
            <div style={{ padding: 24 }}>{t('loading_payment')}</div>
          )}
        </div>

        <div
          style={{
            padding: '12px 16px',
            borderTop: '1px solid rgba(0,0,0,0.08)',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          {iframeUrl && (
            <a className="tp-btn tp-btn-2" href={iframeUrl} target="_blank" rel="noreferrer">
              {t('open_in_new_tab')}
            </a>
          )}
          <button type="button" className="tp-btn tp-btn-border" onClick={onClose}>
            {t('close')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PaymentModal;
