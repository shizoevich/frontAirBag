import { productTitle, productDescription } from '@/utils/product-text';

const product = {
  title: 'ПП Nissan',
  description: 'Из RemOnline',
  title_uk: 'Піропатрон Nissan',
  title_ru: 'Пиропатрон Nissan',
  title_en: '',
  description_uk: 'Опис',
  description_ru: '   ',
  description_en: '',
};

describe('productTitle', () => {
  it('берёт перевод на язык страницы', () => {
    expect(productTitle(product, 'uk')).toBe('Піропатрон Nissan');
    expect(productTitle(product, 'ru')).toBe('Пиропатрон Nissan');
  });

  it('пустой перевод — название из RemOnline', () => {
    expect(productTitle(product, 'en')).toBe('ПП Nissan');
  });

  it('товар без переводов (старая копия в корзине) — название из RemOnline', () => {
    expect(productTitle({ title: 'Ремень' }, 'uk')).toBe('Ремень');
  });

  it('неизвестный язык — название из RemOnline', () => {
    expect(productTitle(product, 'de')).toBe('ПП Nissan');
  });

  it('нет товара — пустая строка', () => {
    expect(productTitle(undefined, 'uk')).toBe('');
  });
});

describe('productDescription', () => {
  it('берёт перевод на язык страницы', () => {
    expect(productDescription(product, 'uk')).toBe('Опис');
  });

  it('перевод из одних пробелов считается пустым', () => {
    expect(productDescription(product, 'ru')).toBe('Из RemOnline');
  });

  it('пусто и в переводе, и в RemOnline — пустая строка', () => {
    expect(productDescription({ title: 'X', description: null, description_en: '' }, 'en')).toBe('');
  });
});
