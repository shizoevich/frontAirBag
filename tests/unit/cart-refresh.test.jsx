import React from 'react';
import { render, screen } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Корзина обновляет данные товаров с сервера (AD-108).
 *
 * Раньше в localStorage лежала полная копия товара на момент добавления, и
 * корзина показывала старые название, цену, остаток и фото, а заказ бэкенд
 * считал по текущей цене. Теперь хранятся только id и количество, остальное
 * перезапрашивается.
 */

vi.mock('@/utils/toast', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));

// Ответ сервера на /goods/?id__in=… — подменяем эндпоинт целиком.
let serverGoods = [];
let serverFails = false;
const requested = [];
vi.mock('@/redux/features/productsApi', () => ({
  productsApi: {
    endpoints: {
      getCartGoods: {
        initiate: (ids) => () => {
          requested.push(ids);
          return {
            unwrap: () => (serverFails
              ? Promise.reject(new Error('network'))
              : Promise.resolve(serverGoods.filter((g) => ids.includes(g.id)))),
          };
        },
      },
    },
  },
}));

let cartState;
vi.mock('react-redux', async (importOriginal) => ({
  ...(await importOriginal()),
  useSelector: (selector) => selector({ cart: cartState }),
}));
vi.mock('next-intl', () => ({ useTranslations: () => (key) => key }));

const { reconcileCart, fromStoredCart, toStoredCart } = await import('@/utils/cart-sync');
const cartReducer = (await import('@/redux/features/cartSlice')).default;
const { get_cart_products, add_cart_product, CART_STATUS } = await import('@/redux/features/cartSlice');
const { refreshCart } = await import('@/redux/features/cartRefresh');
const CartSyncGate = (await import('@/components/cart-components/cart-sync-gate')).default;
const CartOutOfStock = (await import('@/components/cart-components/cart-out-of-stock')).default;

const good = (id, extra = {}) => ({
  id, title: `Товар ${id}`, title_ru: '', price_minor: 10000, residue: 5, images: [], ...extra,
});

const makeStore = () => configureStore({ reducer: { cart: cartReducer } });
const stored = () => JSON.parse(localStorage.getItem('cart_products'));

beforeEach(() => {
  localStorage.clear();
  serverGoods = [];
  serverFails = false;
  requested.length = 0;
});

describe('что хранится в localStorage', () => {
  it('только id и количество', () => {
    expect(toStoredCart([{ ...good(1), orderQuantity: 2 }])).toEqual([{ id: 1, orderQuantity: 2 }]);
  });

  it('старый формат (полная копия товара) читается без ошибок', () => {
    const old = [
      { _id: 7, title: 'Старое название', price_minor: 1, orderQuantity: 3 },
      { id: 8, title: 'Ещё', orderQuantity: 1 },
      { title: 'без id' },
      { id: 8, orderQuantity: 5 },
    ];
    expect(fromStoredCart(old)).toEqual([{ id: 7, orderQuantity: 3 }, { id: 8, orderQuantity: 1 }]);
  });

  it('добавление в корзину пишет в localStorage только id и количество', () => {
    const store = makeStore();
    store.dispatch(get_cart_products());
    store.dispatch(add_cart_product(good(3)));
    expect(stored()).toEqual([{ id: 3, orderQuantity: 1 }]);
  });

  it('старую корзину переписывает в новый формат при первом чтении', () => {
    localStorage.setItem('cart_products', JSON.stringify([{ ...good(4), orderQuantity: 2 }]));
    const store = makeStore();
    store.dispatch(get_cart_products());
    expect(stored()).toEqual([{ id: 4, orderQuantity: 2 }]);
    expect(store.getState().cart.cartStatus).toBe(CART_STATUS.loading);
  });

  it('повторное чтение при переходе по страницам не затирает данные товаров', async () => {
    localStorage.setItem('cart_products', JSON.stringify([{ id: 1, orderQuantity: 1 }]));
    serverGoods = [good(1)];
    const store = makeStore();
    store.dispatch(get_cart_products());
    await store.dispatch(refreshCart());
    store.dispatch(get_cart_products());
    expect(store.getState().cart.cart_products[0].title).toBe('Товар 1');
  });
});

describe('правила сверки', () => {
  const items = [
    { ...good(1, { price_minor: 5000 }), orderQuantity: 1 },
    { ...good(2), orderQuantity: 4 },
    { ...good(3), orderQuantity: 2 },
    { id: 4, orderQuantity: 1 },
  ];

  it('Т1: данные товара — с сервера', () => {
    const fresh = good(1, { title: 'Новое', price_minor: 7000 });
    const { items: next, repriced } = reconcileCart(items, [1], [fresh]);
    expect(next[0]).toMatchObject({ id: 1, title: 'Новое', price_minor: 7000, orderQuantity: 1 });
    expect(repriced).toEqual([fresh]);
  });

  it('Т2: товар, которого нет в ответе, убирается', () => {
    const { items: next, removed } = reconcileCart(items, [1, 2, 3], [good(1), good(2)]);
    expect(next.map((i) => i.id)).toEqual([1, 2, 4]);
    expect(removed.map((i) => i.id)).toEqual([3]);
  });

  it('Т3: остаток меньше количества — количество урезается до остатка', () => {
    const { items: next, reduced } = reconcileCart(items, [2], [good(2, { residue: 3 })]);
    expect(next.find((i) => i.id === 2).orderQuantity).toBe(3);
    expect(reduced).toHaveLength(1);
  });

  it('остаток 0 — товар остаётся с прежним количеством', () => {
    const { items: next, reduced, removed } = reconcileCart(items, [3], [good(3, { residue: 0 })]);
    expect(next.find((i) => i.id === 3)).toMatchObject({ orderQuantity: 2, residue: 0 });
    expect(reduced).toEqual([]);
    expect(removed).toEqual([]);
  });

  it('товар, добавленный во время запроса, не трогается', () => {
    const { items: next, removed } = reconcileCart(items, [1], [good(1)]);
    expect(next.map((i) => i.id)).toEqual([1, 2, 3, 4]);
    expect(removed).toEqual([]);
  });

  it('при первой сверке цена не считается изменившейся', () => {
    const { repriced } = reconcileCart(items, [4], [good(4)]);
    expect(repriced).toEqual([]);
  });
});

describe('refreshCart', () => {
  it('подтягивает данные и сохраняет в localStorage только id и количество', async () => {
    localStorage.setItem('cart_products', JSON.stringify([
      { id: 1, orderQuantity: 2 }, { id: 2, orderQuantity: 1 },
    ]));
    serverGoods = [good(1, { title: 'Свежее' })];
    const store = makeStore();
    store.dispatch(get_cart_products());

    const changes = await store.dispatch(refreshCart());

    const { cart_products, cartStatus } = store.getState().cart;
    expect(cartStatus).toBe(CART_STATUS.ready);
    expect(cart_products).toHaveLength(1);
    expect(cart_products[0]).toMatchObject({ id: 1, title: 'Свежее', orderQuantity: 2 });
    expect(changes.removed.map((i) => i.id)).toEqual([2]);
    expect(stored()).toEqual([{ id: 1, orderQuantity: 2 }]);
  });

  it('больше 100 товаров — несколько запросов', async () => {
    const ids = Array.from({ length: 150 }, (_, i) => i + 1);
    localStorage.setItem('cart_products', JSON.stringify(ids.map((id) => ({ id, orderQuantity: 1 }))));
    serverGoods = ids.map((id) => good(id));
    const store = makeStore();
    store.dispatch(get_cart_products());

    await store.dispatch(refreshCart());

    expect(requested.map((chunk) => chunk.length)).toEqual([100, 50]);
    expect(store.getState().cart.cart_products).toHaveLength(150);
  });

  it('сервер не ответил — корзина не меняется, статус failed', async () => {
    localStorage.setItem('cart_products', JSON.stringify([{ id: 1, orderQuantity: 2 }]));
    serverFails = true;
    const store = makeStore();
    store.dispatch(get_cart_products());

    const changes = await store.dispatch(refreshCart());

    expect(changes).toBeNull();
    expect(store.getState().cart.cartStatus).toBe(CART_STATUS.failed);
    expect(stored()).toEqual([{ id: 1, orderQuantity: 2 }]);
  });

  it('пустая корзина — без запроса', async () => {
    const store = makeStore();
    store.dispatch(get_cart_products());
    await store.dispatch(refreshCart());
    expect(requested).toEqual([]);
    expect(store.getState().cart.cartStatus).toBe(CART_STATUS.ready);
  });
});

describe('отображение', () => {
  it('пока нет данных товаров — крутилка вместо списка', () => {
    cartState = { cartStatus: CART_STATUS.loading };
    render(<CartSyncGate><p>список</p></CartSyncGate>);
    expect(screen.queryByText('список')).toBeNull();
  });

  it('сервер не ответил — просьба обновить страницу', () => {
    cartState = { cartStatus: CART_STATUS.failed };
    render(<CartSyncGate><p>список</p></CartSyncGate>);
    expect(screen.getByText('loadFailed')).toBeInTheDocument();
  });

  it('данные есть — список', () => {
    cartState = { cartStatus: CART_STATUS.ready };
    render(<CartSyncGate><p>список</p></CartSyncGate>);
    expect(screen.getByText('список')).toBeInTheDocument();
  });

  it('пометка «нет в наличии» только у товара с нулевым остатком', () => {
    const { rerender } = render(<CartOutOfStock product={good(1, { residue: 0 })} />);
    expect(screen.getByText('outOfStock')).toBeInTheDocument();
    rerender(<CartOutOfStock product={good(1, { residue: 2 })} />);
    expect(screen.queryByText('outOfStock')).toBeNull();
  });
});
