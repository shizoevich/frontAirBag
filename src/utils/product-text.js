/**
 * Название и описание товара на языке страницы (AD-98).
 *
 * У товара есть тексты из RemOnline (`title`, `description`) и переводы из
 * админки (`title_uk`, `title_ru`, `title_en`, `description_*`). Показываем
 * перевод на язык страницы; если он пустой — текст из RemOnline; если пусто и
 * там — описание не показываем.
 *
 * Выбор делается только здесь и только на фронте: API отдаёт все языки сразу,
 * поэтому кэш запросов и копия товара в корзине (localStorage) подходят к
 * любому языку, а переключение языка просто перерисовывает текст.
 *
 * Адрес страницы товара строится по `title` из RemOnline, а не по переводу, —
 * чтобы старые ссылки не ломались. Для ссылок эти функции не используются.
 */
function pick(product, field, locale) {
  if (!product) return '';
  const translated = product[`${field}_${locale}`];
  if (typeof translated === 'string' && translated.trim()) return translated.trim();
  const original = product[field];
  return typeof original === 'string' ? original.trim() : '';
}

export function productTitle(product, locale) {
  return pick(product, 'title', locale);
}

export function productDescription(product, locale) {
  return pick(product, 'description', locale);
}
