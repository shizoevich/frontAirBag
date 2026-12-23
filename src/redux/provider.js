'use client';

import { Provider } from 'react-redux';
import store from './store';

// Состояние, с которым стор создан, — то же, что видит сервер: все слайсы
// стартуют без хранилища браузера (auth — анонимом, корзина — пустой).
//
// Во время гидратации useSelector читает его, а не живой стор. Иначе гонка:
// шапка гидратируется первой и уже запросила, например, дерево категорий; быстрый
// ответ приходит до того, как React доберётся до каталога внутри <Suspense>, и
// каталог рисует данные, которых в HTML с сервера не было, — ошибка гидратации
// #418 и перерисовка блока заново (AD-110). После гидратации компоненты сразу
// переходят на живой стор.
const serverState = store.getState();

export function ReduxProvider({ children }) {
  return (
    <Provider store={store} serverState={serverState}>
      {children}
    </Provider>
  );
}
