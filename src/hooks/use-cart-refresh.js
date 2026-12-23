'use client';
import { useCallback } from "react";
import { useDispatch } from "react-redux";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { refreshCart } from "@/redux/features/cartRefresh";
import { productTitle } from "@/utils/product-text";
import { notifyError } from "@/utils/toast";

/**
 * Обновить корзину данными с сервера и сказать покупателю, что поменялось
 * (AD-108): какие товары исчезли из каталога и где урезано количество.
 *
 * Возвращает результат refreshCart: изменения и новую корзину, или null,
 * если сервер не ответил.
 */
const useCartRefresh = () => {
  const dispatch = useDispatch();
  const t = useTranslations("Cart");
  const { locale } = useParams();

  return useCallback(async () => {
    const changes = await dispatch(refreshCart());
    if (!changes) return null;

    if (changes.removed.length > 0) {
      notifyError(t("removedFromCatalog", { count: changes.removed.length }));
    }
    for (const good of changes.reduced) {
      notifyError(t("quantityReduced", { title: productTitle(good, locale), max: good.orderQuantity }));
    }
    return changes;
  }, [dispatch, t, locale]);
};

export default useCartRefresh;
