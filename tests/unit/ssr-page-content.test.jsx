/**
 * AD-110: сервер отдаёт страницу с содержимым, а не крутилку.
 *
 * Раньше обёртка страниц рендерила Loader вместо children, пока useAuthCheck не
 * вернёт true, а на сервере проверка не выполняется никогда — поисковик видел
 * пустую страницу. Теперь страница рендерится всегда; крутилка мини-аппа — класс
 * на <html>, который снимает useAuthCheck. Ждать окончания проверки сессии
 * должен только AuthGuard — иначе в мини-аппе он увёл бы на вход до входа по
 * Telegram.
 */
import React from 'react';
import { renderToString } from 'react-dom/server';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const dispatch = vi.fn();
let state;

vi.mock('react-redux', () => ({
  useDispatch: () => dispatch,
  useSelector: (selector) => selector(state),
}));

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next-intl', () => ({ useLocale: () => 'uk' }));

vi.mock('js-cookie', () => ({ default: { get: () => undefined } }));

const storage = { data: null };
vi.mock('@/utils/authStorage', () => ({ getAuth: () => storage.data }));

vi.mock('@/hooks/use-telegram-webapp', () => ({
  default: () => ({ rawInitData: '', hasInitData: false, sdkSettled: true }),
}));
vi.mock('@/redux/features/auth/authApi', () => ({
  useTelegramAuthMutation: () => [vi.fn()],
}));

vi.mock('@/redux/features/cartSlice', () => ({
  get_cart_products: () => ({ type: 'cart/get' }),
  initialOrderQuantity: () => ({ type: 'cart/qty' }),
}));
// Обновление корзины с сервера (AD-108) проверяет cart-refresh.test.jsx.
vi.mock('@/hooks/use-cart-refresh', () => ({ default: () => vi.fn() }));
vi.mock('@/redux/features/compareSlice', () => ({
  get_compare_products: () => ({ type: 'compare/get' }),
}));
vi.mock('@/components/common/back-to-top', () => ({ default: () => null }));
vi.mock('@/components/common/product-modal', () => ({ default: () => null }));
vi.mock('@/styles/custom-slider.css', () => ({}));
vi.mock('bootstrap/dist/js/bootstrap', () => ({}));

const Wrapper = (await import('@/layout/wrapper')).default;
const AuthGuard = (await import('@/components/auth/auth-guard')).default;
const { TG_AUTH_PENDING_CLASS } = await import('@/hooks/use-auth-check');

const types = () => dispatch.mock.calls.map(([a]) => a?.type);

beforeEach(() => {
  dispatch.mockClear();
  push.mockClear();
  storage.data = null;
  state = {
    auth: { accessToken: null, user: null, authChecked: false },
    productModal: { productItem: null },
  };
  document.documentElement.className = '';
});

describe('обёртка страницы', () => {
  it('на сервере отдаёт содержимое страницы, пока сессия не проверена', () => {
    const html = renderToString(<Wrapper><h1>Подушка VW Golf</h1></Wrapper>);

    expect(html).toContain('<h1>Подушка VW Golf</h1>');
  });

  it('снимает крутилку мини-аппа, когда проверка сессии закончена', () => {
    document.documentElement.classList.add(TG_AUTH_PENDING_CLASS);
    state.auth.authChecked = true;

    render(<Wrapper><p>страница</p></Wrapper>);

    expect(document.documentElement.classList.contains(TG_AUTH_PENDING_CLASS)).toBe(false);
  });

  it('пока проверка идёт, крутилка мини-аппа остаётся', () => {
    document.documentElement.classList.add(TG_AUTH_PENDING_CLASS);

    render(<Wrapper><p>страница</p></Wrapper>);

    expect(document.documentElement.classList.contains(TG_AUTH_PENDING_CLASS)).toBe(true);
  });

  it('вне Telegram без сессии проверка завершается сразу', () => {
    render(<Wrapper><p>страница</p></Wrapper>);

    expect(types()).toContain('auth/authCheckCompleted');
  });
});

describe('AuthGuard', () => {
  it('не уводит на вход, пока сессия не проверена', () => {
    render(<AuthGuard><p>кабинет</p></AuthGuard>);

    expect(push).not.toHaveBeenCalled();
  });

  it('после проверки аноним уходит на вход', () => {
    state.auth.authChecked = true;

    render(<AuthGuard><p>кабинет</p></AuthGuard>);

    expect(push).toHaveBeenCalledWith('/uk/login');
  });

  it('после проверки вошедший видит страницу', () => {
    state.auth = { accessToken: 'token', user: null, authChecked: true };

    const { getByText } = render(<AuthGuard><p>кабинет</p></AuthGuard>);

    expect(getByText('кабинет')).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
});
