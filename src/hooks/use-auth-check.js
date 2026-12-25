'use client';
import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import Cookies from "js-cookie";
import { authCheckCompleted, userLoggedIn } from "@/redux/features/auth/authSlice";
import { getAuth } from "@/utils/authStorage";
import useTelegramWebApp from "@/hooks/use-telegram-webapp";
import { buildTelegramInitPayload, runTelegramAuthOnce } from "@/utils/telegram";
import { useTelegramAuthMutation } from "@/redux/features/auth/authApi";

// Класс на <html>, под которым мини-апп показывает крутилку вместо страницы.
// Ставит его скрипт в `src/app/[locale]/layout.jsx` до первой отрисовки.
export const TG_AUTH_PENDING_CLASS = "tg-auth-pending";

function readStoredAuth() {
    const fromStorage = getAuth();
    if (fromStorage?.accessToken) return fromStorage;
    try {
        const cookieRaw = Cookies.get('userInfo');
        const fromCookie = cookieRaw ? JSON.parse(cookieRaw) : null;
        if (fromCookie?.accessToken) return fromCookie;
    } catch {
        // повреждённый cookie — игнорируем
    }
    return null;
}

/**
 * Восстановление сессии при загрузке.
 *
 * Есть сохранённая сессия — она и есть ответ. Нет — в мини-аппе спрашиваем
 * бэкенд по Telegram: известный аккаунт входит бесшовно, неизвестный остаётся
 * анонимом и смотрит каталог (ADR-0021).
 *
 * Итог пишется в `auth.authChecked`: по нему AuthGuard решает, уводить ли на
 * вход, а крутилка мини-аппа (класс TG_AUTH_PENDING_CLASS) снимается. Страницу
 * хук не блокирует — она рендерится сразу и на сервере (AD-110).
 */
export default function useAuthCheck() {
    const dispatch = useDispatch();
    const authChecked = useSelector((state) => state.auth.authChecked);
    const { rawInitData, hasInitData, sdkSettled } = useTelegramWebApp();
    const [telegramAuth] = useTelegramAuthMutation();

    useEffect(() => {
        if (authChecked) return;
        const done = () => dispatch(authCheckCompleted());

        const stored = readStoredAuth();
        if (stored?.accessToken) {
            dispatch(userLoggedIn({ accessToken: stored.accessToken, user: stored.user ?? null }));
            done();
            return;
        }

        // SDK ещё грузится — рано решать, что мы не в Telegram
        if (!sdkSettled) return;

        const payload = hasInitData ? buildTelegramInitPayload({ rawInitData }) : null;
        if (!payload) {
            done();
            return;
        }

        // Завершение проверки отмечает сама мутация (authApi → telegramAuth),
        // после того как применит вход: так AuthGuard не увидит «проверено, токена
        // ещё нет». Флаг общий (Redux), уход со страницы во время запроса не мешает.
        runTelegramAuthOnce(() => telegramAuth(payload).unwrap().catch(() => null));
    }, [authChecked, dispatch, hasInitData, rawInitData, sdkSettled, telegramAuth]);

    useEffect(() => {
        if (authChecked) document.documentElement.classList.remove(TG_AUTH_PENDING_CLASS);
    }, [authChecked]);

    return authChecked;
}
