'use client';
import React from 'react';
import { useSelector } from 'react-redux';
import { useTranslations } from 'next-intl';
import Loader from '@/components/loader/loader';
import { CART_STATUS } from '@/redux/features/cartSlice';

/**
 * Список товаров корзины — только когда пришли их данные с сервера (AD-108).
 *
 * В localStorage лежат лишь id и количество, поэтому до первой сверки
 * показывать нечего: вместо пустых строк без названия и цены — крутилка, а
 * если сервер не ответил — просьба обновить страницу. Одна заглушка на все
 * места, где выводится корзина: страница корзины, мини-корзина, оформление.
 */
const CartSyncGate = ({ children }) => {
  const { cartStatus } = useSelector((state) => state.cart);
  const t = useTranslations('Cart');

  if (cartStatus === CART_STATUS.loading) {
    return (
      <div className="cart-sync-gate">
        <Loader spinner="fade" loading />
      </div>
    );
  }
  if (cartStatus === CART_STATUS.failed) {
    return <p className="cart-sync-gate text-danger">{t('loadFailed')}</p>;
  }
  return children;
};

export default CartSyncGate;
