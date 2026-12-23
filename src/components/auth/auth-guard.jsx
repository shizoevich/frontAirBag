'use client';
import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import { getAuth } from '@/utils/authStorage';
import Loader from '../loader/loader';

/**
 * Страницы только для вошедших: кабинет, заказы, профиль, чекаут.
 *
 * Аноним уводится на вход, а адрес запоминается — после входа вернём сюда.
 * Гостей нет (ADR-0021), поэтому `requireAuth="user"` и `requireAuth={true}`
 * означают одно и то же; старое написание оставлено ради вызывающего кода.
 *
 * Решение принимается только после восстановления сессии (`auth.authChecked`,
 * его ставит useAuthCheck в обёртке страницы): в мини-аппе вход по Telegram
 * идёт уже после первого рендера, и без ожидания гард увёл бы клиента на вход.
 */
const AuthGuard = ({ children, requireAuth = true, redirectTo = null }) => {
  const router = useRouter();
  const locale = useLocale();
  const { accessToken, authChecked } = useSelector((state) => state.auth);

  useEffect(() => {
    if (!authChecked || !requireAuth) return;

    const isAuthenticated = getAuth()?.accessToken || accessToken;
    if (isAuthenticated) return;

    const currentPath = window.location.pathname + window.location.search;
    localStorage.setItem('redirectAfterLogin', currentPath);
    router.push(redirectTo || `/${locale}/login`);
  }, [authChecked, accessToken, router, locale, requireAuth, redirectTo]);

  if (!authChecked) {
    return <Loader loading={true} />;
  }

  const isAuthenticated = getAuth()?.accessToken || accessToken;
  if (requireAuth && !isAuthenticated) {
    return <Loader loading={true} />;
  }

  return children;
};

export default AuthGuard;
