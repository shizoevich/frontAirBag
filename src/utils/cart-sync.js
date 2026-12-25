/**
 * Корзина в браузере: что хранится и как сверяется с сервером (AD-108).
 *
 * В localStorage лежат только id товара и количество. Название, цена, остаток
 * и фото — с сервера: корзина перезапрашивает их при каждом открытии страницы
 * и перед созданием заказа. Раньше в localStorage лежала полная копия товара
 * на момент добавления, и корзина показывала старые цену и название, а заказ
 * бэкенд считал по текущей цене.
 */

export const CART_STORAGE_KEY = 'cart_products';

/** То, что пишется в localStorage: только id и количество. */
export function toStoredCart(items) {
  return items.map((item) => ({ id: item.id, orderQuantity: item.orderQuantity }));
}

/**
 * Читает сохранённую корзину. Понимает и старый формат — полную копию товара
 * с `id` или `_id`: берёт из неё только id и количество, остальное приедет
 * с сервера. Битые записи и повторы отбрасывает.
 */
export function fromStoredCart(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const items = [];
  for (const entry of raw) {
    const id = Number(entry?.id ?? entry?._id);
    const orderQuantity = Number(entry?.orderQuantity);
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    items.push({ id, orderQuantity: Number.isInteger(orderQuantity) && orderQuantity > 0 ? orderQuantity : 1 });
  }
  return items;
}

/** Товара нет в наличии: в корзине остаётся с пометкой, заказ не оформить. */
export function isCartItemUnavailable(item) {
  return Number(item?.residue ?? 0) <= 0;
}

/**
 * Сверяет корзину со свежими данными товаров.
 *
 * `requestedIds` — id, по которым ходили на сервер. Товары, добавленные в
 * корзину, пока шёл запрос, в нём не участвовали: их не трогаем, иначе они
 * пропали бы как «исчезнувшие из каталога».
 *
 * Правила:
 * - товара нет в ответе — он исчез из каталога, убираем из корзины;
 * - остаток стал меньше количества — уменьшаем количество до остатка, как при
 *   ручном вводе количества больше остатка;
 * - остаток 0 — товар остаётся в корзине с прежним количеством и пометкой
 *   «нет в наличии», оформить заказ нельзя, пока его не уберут.
 *
 * Возвращает новую корзину и что изменилось — для сообщений покупателю.
 */
export function reconcileCart(items, requestedIds, goods) {
  const requested = new Set(requestedIds);
  const byId = new Map((goods || []).map((good) => [good.id, good]));
  const result = { items: [], removed: [], reduced: [], repriced: [] };

  for (const item of items) {
    if (!requested.has(item.id)) {
      result.items.push(item);
      continue;
    }
    const good = byId.get(item.id);
    if (!good) {
      result.removed.push(item);
      continue;
    }
    const residue = Number(good.residue ?? 0);
    let orderQuantity = item.orderQuantity;
    if (residue > 0 && orderQuantity > residue) {
      orderQuantity = residue;
      result.reduced.push({ ...good, orderQuantity });
    }
    // Цену сравниваем, только если она уже была известна: при первой сверке
    // после загрузки страницы в корзине ещё нет ничего, кроме id и количества.
    if (item.price_minor !== undefined && Number(item.price_minor) !== Number(good.price_minor)) {
      result.repriced.push(good);
    }
    result.items.push({ ...good, id: good.id, orderQuantity });
  }

  return result;
}
