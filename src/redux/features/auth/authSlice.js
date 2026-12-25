import { createSlice } from "@reduxjs/toolkit";
import Cookies from "js-cookie";

// Гостей нет (ADR-0021): состояние — либо сессия аккаунта, либо аноним.
//
// Стор стартует анонимом и в браузере: так же, как его видит сервер, иначе
// гидратация не сходится (шапка «Вхід» с сервера против «Мій профіль» в браузере)
// и React перерисовывает страницу целиком (AD-110). Сессию из хранилища сразу
// после гидратации восстанавливают AuthInitializer и useAuthCheck; запросы к API
// берут токен из хранилища сами (apiSlice → resolveBestAccessToken).
//
// `authChecked` — восстановление сессии при загрузке завершено (см. useAuthCheck):
// до этого «токена нет» ещё не значит «аноним» — в мини-аппе идёт вход по Telegram.
const initialState = { accessToken: null, user: null, authChecked: false };

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    userLoggedIn: (state, { payload }) => {
      // Обновляем только те поля, которые присутствуют в payload
      if (payload.accessToken !== undefined) {
        state.accessToken = payload.accessToken;
      }
      if (payload.user !== undefined) {
        state.user = payload.user;
      }
    },
    authCheckCompleted: (state) => {
      state.authChecked = true;
    },
    userLoggedOut: (state) => {
      state.accessToken = null;
      state.user = null;
      Cookies.remove('userInfo');
      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem('userInfo');
        } catch {
          // хранилище недоступно — нечего чистить
        }
      }
    },
  },
});

export const { userLoggedIn, userLoggedOut, authCheckCompleted } = authSlice.actions;
export default authSlice.reducer;
