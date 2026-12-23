'use client'
import React, { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import "@/styles/custom-slider.css";

if (typeof window !== "undefined") {
  require("bootstrap/dist/js/bootstrap");
}
// internal
import BackToTopCom from "@/components/common/back-to-top";
import ProductModal from "@/components/common/product-modal";
import {get_cart_products,initialOrderQuantity} from "@/redux/features/cartSlice";
import { get_compare_products } from "@/redux/features/compareSlice";
import useAuthCheck from "@/hooks/use-auth-check";
import useCartRefresh from "@/hooks/use-cart-refresh";
import Loader from "@/components/loader/loader";

/**
 * Общая обёртка страниц.
 *
 * Содержимое страницы рендерится всегда, в том числе на сервере: поисковик
 * должен получить текст страницы в HTML, а не крутилку (AD-110). Крутилка
 * остаётся только для мини-аппа на время входа по Telegram: её включает класс
 * `tg-auth-pending` на `<html>`, который ставит скрипт в layout ещё до первой
 * отрисовки, а снимает `useAuthCheck`. Поэтому в мини-аппе нет мигания
 * «страница → крутилка → страница»: страница до входа просто не видна.
 */
const Wrapper = ({ children }) => {
  const { productItem } = useSelector((state) => state.productModal);
  const dispatch = useDispatch();
  useAuthCheck();
  const refreshCartGoods = useCartRefresh();

  // Обёртка монтируется на каждой странице, поэтому данные товаров корзины
  // обновляются при открытии сайта и при каждом переходе — в том числе в
  // корзину и в оформление заказа (AD-108).
  useEffect(() => {
    dispatch(get_cart_products());
    dispatch(get_compare_products());
    dispatch(initialOrderQuantity());
    refreshCartGoods();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);

  return (
    <>
      <div className="tg-auth-loader" aria-hidden="true">
        <Loader spinner="fade" loading />
      </div>
      <div id="wrapper">
        {children}
        <BackToTopCom />
        {/* product modal start */}
        {productItem && <ProductModal />}
        {/* product modal end */}
      </div>
    </>
  );
};

export default Wrapper;
