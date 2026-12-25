'use client';
import React from 'react';
import { useTranslations } from 'next-intl';
import { isCartItemUnavailable } from '@/utils/cart-sync';

/**
 * Пометка «нет в наличии» у товара корзины (AD-108). Товар с нулевым остатком
 * остаётся в корзине, но заказ с ним не оформить, пока его не уберут.
 */
const CartOutOfStock = ({ product }) => {
  const t = useTranslations('Cart');
  if (!isCartItemUnavailable(product)) return null;
  return <span className="cart-out-of-stock">{t('outOfStock')}</span>;
};

export default CartOutOfStock;
