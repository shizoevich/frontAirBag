import { createSlice } from "@reduxjs/toolkit";
import { getLocalStorage, setLocalStorage } from "@/utils/localstorage";
import { notifyError, notifySuccess } from "@/utils/toast";
import {
  CART_STORAGE_KEY, fromStoredCart, reconcileCart, toStoredCart,
} from "@/utils/cart-sync";

/**
 * Состояние сверки корзины с сервером (AD-108):
 * - `loading` — корзина прочитана из localStorage, там только id и количество,
 *   данных товаров ещё нет — показывать нечего;
 * - `ready` — данные товаров получены (или корзина пуста);
 * - `failed` — первая сверка не удалась, данных товаров нет.
 * Повторные сверки статус не сбрасывают: на экране остаются последние данные.
 */
export const CART_STATUS = { loading: "loading", ready: "ready", failed: "failed" };

// В localStorage — только id и количество, данные товара приезжают с сервера.
const persistCart = (state) => {
  setLocalStorage(CART_STORAGE_KEY, toStoredCart(state.cart_products));
};

const initialState = {
  cart_products: [],
  cartLoaded: false,
  cartStatus: CART_STATUS.loading,
  orderQuantity: 1,
  cartMiniOpen:false,
};

export const cartSlice = createSlice({
  name: "cart",
  initialState,
  reducers: {
    add_cart_product: (state, { payload }) => {
      // Use id or _id for product identification (normalize field)
      const productId = payload.id || payload._id;
      // Получаем доступное количество товара (residue)
      const availableQuantity = payload.residue || 0;
      
      // Если товара нет в наличии, показываем ошибку
      if (availableQuantity <= 0) {
        notifyError("Товар отсутствует на складе!");
        return;
      }
      
      // Find product in cart
      const existingIndex = state.cart_products.findIndex((i) => (i.id || i._id) === productId);
      
      if (existingIndex === -1) {
        // Проверяем, не превышает ли заказываемое количество доступное
        if (state.orderQuantity <= availableQuantity) {
          // Add new product
          const newItem = {
            ...payload,
            id: productId, // ensure id field always present
            orderQuantity: state.orderQuantity,
          };
          state.cart_products.push(newItem);
          notifySuccess(`${state.orderQuantity} ${payload.title} добавлено в корзину`);
        } else {
          notifyError(`Доступно только ${availableQuantity} шт. товара!`);
        }
      } else {
        // Increment quantity for existing product
        const item = state.cart_products[existingIndex];
        
        // Проверяем, не превышает ли итоговое количество доступное
        if ((item.orderQuantity + state.orderQuantity) <= availableQuantity) {
          item.orderQuantity += state.orderQuantity;
          notifySuccess(`${state.orderQuantity} ${item.title} добавлено в корзину`);
        } else {
          notifyError(`В корзине уже ${item.orderQuantity} шт. Доступно всего ${availableQuantity} шт.`);
        }
      }
      persistCart(state);
    },
    increment: (state, { payload }) => {
      state.orderQuantity = state.orderQuantity + 1;
    },
    decrement: (state, { payload }) => {
      state.orderQuantity =
        state.orderQuantity > 1
          ? state.orderQuantity - 1
          : (state.orderQuantity = 1);
    },
    setQuantity: (state, { payload }) => {
      // Устанавливает конкретное значение количества
      state.orderQuantity = payload > 0 ? payload : 1;
    },
    quantityIncrement: (state, { payload }) => {
      const productId = payload.id || payload._id;
      state.cart_products = state.cart_products.map((item) => {
        const itemId = item.id || item._id;
        if (itemId === productId) {
          // Используем residue вместо quantity для ограничения
          const maxQty = item.residue || 0;
          if (maxQty > item.orderQuantity) {
            item.orderQuantity = item.orderQuantity + 1;
            notifySuccess(`Количество ${item.title} увеличено`);
          } else {
            notifyError(`Доступно только ${maxQty} шт. товара!`);
          }
        }
        return { ...item };
      });
      persistCart(state);
    },
    setCartQuantity: (state, { payload }) => {
      // Устанавливает точное количество товара в корзине (ручной ввод)
      const productId = payload.id || payload._id;
      const requested = Number(payload.quantity);

      if (!Number.isInteger(requested) || requested < 1) {
        return;
      }

      state.cart_products = state.cart_products.map((item) => {
        const itemId = item.id || item._id;
        if (itemId !== productId) {
          return item;
        }
        // Страховка на случай, если остаток изменился после рендера
        const maxQty = Number(item.residue ?? 0);
        if (maxQty <= 0) {
          notifyError(`Товар отсутствует на складе!`);
          return item;
        }
        if (requested > maxQty) {
          notifyError(`Доступно только ${maxQty} шт. товара!`);
          return { ...item, orderQuantity: maxQty };
        }
        return { ...item, orderQuantity: requested };
      });
      persistCart(state);
    },
    quantityDecrement: (state, { payload }) => {
      const productId = payload.id || payload._id;
      state.cart_products = state.cart_products.map((item) => {
        const itemId = item.id || item._id;
        if (itemId === productId) {
          if (item.orderQuantity > 1) {
            item.orderQuantity = item.orderQuantity - 1;
            notifySuccess(`Количество ${item.title} уменьшено`);
          } else {
            notifyError("Минимальное количество: 1");
          }
        }
        return { ...item };
      });
      persistCart(state);
    },
    remove_product: (state, { payload }) => {
      const productId = payload.id;
      state.cart_products = state.cart_products.filter((item) => {
        const itemId = item.id || item._id;
        return itemId !== productId;
      });
      persistCart(state);
      notifyError(`${payload.title} Remove from cart`);
    },
    // Читает корзину из localStorage один раз за жизнь вкладки: store живёт
    // дольше страницы, и повторное чтение при каждом переходе затирало бы уже
    // полученные данные товаров голыми id.
    get_cart_products: (state) => {
      if (state.cartLoaded) return;
      state.cartLoaded = true;
      state.cart_products = fromStoredCart(getLocalStorage(CART_STORAGE_KEY));
      state.cartStatus = state.cart_products.length ? CART_STATUS.loading : CART_STATUS.ready;
      // Переписываем старый формат (полная копия товара) в новый сразу.
      persistCart(state);
    },
    // Свежие данные товаров с сервера: правила — в reconcileCart.
    sync_cart_products: (state, { payload }) => {
      const { ids, goods } = payload;
      state.cart_products = reconcileCart(state.cart_products, ids, goods).items;
      state.cartStatus = CART_STATUS.ready;
      persistCart(state);
    },
    cart_sync_failed: (state) => {
      if (state.cartStatus === CART_STATUS.loading) {
        state.cartStatus = CART_STATUS.failed;
      }
    },
    initialOrderQuantity: (state, { payload }) => {
      state.orderQuantity = 1;
    },
    clearCart:(state) => {
      state.cart_products = [];
      state.cartStatus = CART_STATUS.ready;
      persistCart(state);
    },
    openCartMini:(state,{payload}) => {
      state.cartMiniOpen = true
    },
    closeCartMini:(state,{payload}) => {
      state.cartMiniOpen = false
    },
  },
});

export const {
  add_cart_product,
  increment,
  decrement,
  setQuantity,
  get_cart_products,
  sync_cart_products,
  cart_sync_failed,
  remove_product,
  quantityIncrement,
  quantityDecrement,
  setCartQuantity,
  initialOrderQuantity,
  clearCart,
  openCartMini,
  closeCartMini,
} = cartSlice.actions;
export default cartSlice.reducer;
