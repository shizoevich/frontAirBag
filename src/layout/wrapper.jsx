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

const Wrapper = ({ children }) => {
  const { productItem } = useSelector((state) => state.productModal);
  const dispatch = useDispatch();
  const authChecked = useAuthCheck();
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

  return !authChecked ? (
    <div
      className="d-flex align-items-center justify-content-center"
      style={{ height: "100vh" }}
    >
      <Loader spinner="fade" loading={!authChecked} />
    </div>
  ) : (
    <div id="wrapper">
      {children}
      <BackToTopCom />
      {/* product modal start */}
      {productItem && <ProductModal />}
      {/* product modal end */}
    </div>
  );
};

export default Wrapper;
