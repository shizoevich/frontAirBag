import { productsApi } from "./productsApi";
import { cart_sync_failed, sync_cart_products } from "./cartSlice";
import { reconcileCart } from "@/utils/cart-sync";

// Потолок страницы API товаров (CustomLimitOffsetPagination.max_limit).
const IDS_PER_REQUEST = 100;

/**
 * Перезапрашивает данные товаров корзины и применяет их (AD-108).
 *
 * Возвращает то, что изменилось (`removed`, `reduced`, `repriced`), и новую
 * корзину (`items`) — для сообщений покупателю и для создания заказа. При
 * ошибке сети возвращает null, корзину не трогает.
 */
export const refreshCart = () => async (dispatch, getState) => {
  const ids = getState().cart.cart_products.map((item) => item.id);
  if (ids.length === 0) {
    return { items: [], removed: [], reduced: [], repriced: [] };
  }

  const chunks = [];
  for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
    chunks.push(ids.slice(i, i + IDS_PER_REQUEST));
  }

  let goods;
  try {
    const pages = await Promise.all(
      chunks.map((chunk) =>
        dispatch(
          productsApi.endpoints.getCartGoods.initiate(chunk, { forceRefetch: true, subscribe: false })
        ).unwrap()
      )
    );
    goods = pages.flat();
  } catch (error) {
    console.error("Cart refresh failed:", error);
    dispatch(cart_sync_failed());
    return null;
  }

  // Сравниваем с корзиной на момент ответа: пока шёл запрос, покупатель мог
  // что-то добавить или убрать. Редьюсер применит те же правила к тому же
  // состоянию, поэтому сообщения и корзина не разойдутся.
  const changes = reconcileCart(getState().cart.cart_products, ids, goods);
  dispatch(sync_cart_products({ ids, goods }));
  return changes;
};
