'use client';
import React from 'react';
import Image from 'next/image';
import BlurImage from '@/components/common/BlurImage';
import Link from 'next/link';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslations } from 'next-intl';
import { useParams } from 'next/navigation';
import { productTitle } from '@/utils/product-text';
// internal
import useCartInfo from '@/hooks/use-cart-info';
import empty_cart_img from '@assets/img/product/cartmini/empty-cart.png';
import QuantityInput from '@/components/common/quantity-input';
import { clearCart, closeCartMini, remove_product, setCartQuantity } from '@/redux/features/cartSlice';
import { getProductImage, getProductId } from '@/utils/image-utils';
import { slugify } from '@/utils/slugify';
import CartSyncGate from '@/components/cart-components/cart-sync-gate';
import CartOutOfStock from '@/components/cart-components/cart-out-of-stock';

const CartMiniSidebar = () => {
  const { cart_products, cartMiniOpen } = useSelector((state) => state.cart);
  const { total } = useCartInfo();
  const dispatch = useDispatch();
  const t = useTranslations('Cart');
  const { locale } = useParams();

  // handle remove product
  const handleRemovePrd = (prd) => {
    dispatch(remove_product(prd))
  }

// handle close cart mini 
const handleCloseCartMini = () => {
  dispatch(closeCartMini())
}
  return (
    <>
      <div className={`cartmini__area tp-all-font-roboto ${cartMiniOpen ? 'cartmini-opened' : ''}`}>
        <div className="cartmini__wrapper d-flex justify-content-between flex-column">
          <div className="cartmini__top-wrapper">
            <div className="cartmini__top p-relative">
              <div className="cartmini__top-title">
                <h4>{t('shoppingCart')}</h4>
              </div>
              <div className="cartmini__close">
                <button onClick={() => dispatch(closeCartMini())} type="button" className="cartmini__close-btn cartmini-close-btn">
                  <i className="fal fa-times"></i>
                </button>
              </div>
            </div>
            {cart_products.length > 0 && <CartSyncGate><div className="cartmini__widget">
              {cart_products.map((item,i) => (
                <div key={i} className="cartmini__widget-item">
                  <div className="cartmini__thumb">
                    {(() => {
  // Use utility functions for product ID and image
  const productId = getProductId(item);
  const productImage = getProductImage(item);
  
  return (
    <Link href={`/${locale}/product/${slugify(item.title)}-${productId}`}>
      <div style={{ width: '70px', height: '70px', position: 'relative' }}>
        <BlurImage image={productImage} alt={productTitle(item, locale) || 'product img'} />
      </div>
    </Link>
  );
})()}

                  </div>
                  <div className="cartmini__content">
                    <h5 className="cartmini__title">
                      <Link href={`/${locale}/product/${slugify(item.title)}-${getProductId(item)}`}>{productTitle(item, locale)}</Link>
                    </h5>
                    <CartOutOfStock product={item} />
                    {/*
                      Счётчик и цена в одну строку: так блок товара укладывается
                      в высоту картинки. Раньше цена и счётчик шли друг под
                      другом и уезжали ниже неё.
                    */}
                    <div className="cartmini__row">
                      <QuantityInput
                        value={item.orderQuantity}
                        max={Number(item.residue ?? 0)}
                        onChange={(quantity) => dispatch(setCartQuantity({ id: getProductId(item), quantity }))}
                      />
                      {item.discount > 0 ? <span className="cartmini__price">${(Number(item.price_minor / 100 || 0)  - (Number(item.price_minor / 100 || 0) * Number(item.discount))).toFixed(2)}</span> : <span className="cartmini__price">{(Number(item.price_minor / 100 || 0)).toFixed(2)}₴</span>}
                    </div>
                  </div>
                  <a onClick={() => handleRemovePrd({ title: item.title, id: item.id || item._id })} className="cartmini__del cursor-pointer"><i className="fa-regular fa-xmark"></i></a>
                </div>
              ))}
            </div></CartSyncGate>}
            {/* if no item in cart */}
            {cart_products.length === 0 && <div className="cartmini__empty text-center">
              <Image src={empty_cart_img} alt="empty-cart-img" />
              <p>{t('yourCartIsEmpty')}</p>
              <Link href={`/${locale}`} onClick={handleCloseCartMini} className="tp-btn">{t('goToShop')}</Link>
            </div>}
          </div>
          <div className="cartmini__checkout">
            <div className="cartmini__checkout-title mb-30">
              <h4>{t('subtotal')}</h4>
              <span>{(total).toFixed(2)}₴</span>
            </div>
            {/*
              Кнопки «Переглянути кошик» здесь нет намеренно: модалка и есть
              корзина, а переход на её страницу уводил клиента на шаг назад
              вместо оформления. Ведём сразу к оформлению заказа.
            */}
            <div className="cartmini__checkout-btn">
              <Link href={`/${locale}/checkout`} onClick={handleCloseCartMini} className="tp-btn w-100">{t('checkout')}</Link>
              {cart_products.length > 0 && (
                <button
                  type="button"
                  className="cartmini__clear-btn"
                  onClick={() => dispatch(clearCart())}
                >
                  {t('clearCart')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      {/* overlay start */}
      <div onClick={handleCloseCartMini} className={`body-overlay ${cartMiniOpen ? 'opened' : ''}`}></div>
      {/* overlay end */}
    </>
  );
};

export default CartMiniSidebar;