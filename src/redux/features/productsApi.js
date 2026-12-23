import { apiSlice } from "../api/apiSlice";

/**
 * Запрос списка товаров витрины.
 *
 * `seed` — соль перемешивания на визит (см. utils/visit-seed.js). Без явной
 * сортировки бэкенд перемешивает каталог по ней, поэтому seed идёт во все
 * запросы витрины — и в поиск, и в категорию, и с фильтрами: иначе каждая
 * комбинация жила бы в своей раскладке. При `ordering` бэкенд seed игнорирует.
 */
export function buildGoodsListQuery({
  limit = 12, offset = 0, categoryId = null, searchText = '', ordering = '',
  priceMin = '', priceMax = '', inStock = false, seed = '',
} = {}) {
  let url = `/goods/?limit=${limit}&offset=${offset}`;

  if (categoryId) {
    url += `&category_id=${categoryId}`;
  }

  if (searchText) {
    url += `&title__icontains=${encodeURIComponent(searchText)}`;
  }

  if (ordering) {
    url += `&ordering=${ordering}`;
  }

  if (priceMin !== '' && priceMin !== null) {
    url += `&price_minor__gte=${Math.round(Number(priceMin) * 100)}`;
  }

  if (priceMax !== '' && priceMax !== null) {
    url += `&price_minor__lte=${Math.round(Number(priceMax) * 100)}`;
  }

  if (inStock) {
    url += `&residue__gt=0`;
  }

  if (seed) {
    url += `&seed=${encodeURIComponent(seed)}`;
  }

  return url;
}

export const productsApi = apiSlice.injectEndpoints({
  overrideExisting: true,
  endpoints: (builder) => ({
    // Получение всех товаров с фильтрацией и пагинацией
    getAllProducts: builder.query({
      query: (args) => {
        const url = buildGoodsListQuery(args);
        console.log('Запрос всех товаров:', url);
        return url;
      },
      transformResponse: (response) => {
        console.log('Ответ API всех товаров:', response);
        return response;
      },
      providesTags: ['AllProducts'],
    }),

        // Получение товара по ID (работает с id и id_remonline)
        getProductsByIds: builder.query({
          query: (id) => {
            // Если ID числовой и длинный (>1000000), вероятно это id_remonline
            // Иначе - обычный id
            const paramName = id > 1000000 ? 'id_remonline' : 'id';
            return `/goods/?${paramName}=${id}`;
          },
          transformResponse: (response) => {
            console.log('Ответ API товара по ID:', response);
            // Возвращаем первый найденный товар или пустой объект
            return response.results && response.results.length > 0 ? response.results[0] : null;
          },
          providesTags: (result, error, id) => result ? [{ type: 'Product', id: result.id }] : [],
        }),

       // Получение товаров по массиву ID (несколько товаров)
       getProductsByMultipleIds: builder.query({
        query: (ids) => {
          if (Array.isArray(ids) && ids.length > 0) {
            // Убираем дубликаты ID
            const uniqueIds = [...new Set(ids)];
            // together_buy хранит id из RemOnline, а не внутренние id,
            // поэтому фильтруем по id_remonline (список через запятую).
            const idsParam = uniqueIds.join(',');
            return `/goods/?id_remonline__in=${idsParam}`;
          }
          return '/goods/';
        },
        transformResponse: (response) => {
          console.log('Ответ API товаров по нескольким ID:', response);
          // API возвращает { count, next, previous, results: [...] }
          // Преобразуем в формат { data: [...], count, next, previous }
          return {
            data: response.results || [],
            count: response.count || 0,
            next: response.next,
            previous: response.previous
          };
        },
        providesTags: (result, error, ids) => {
          if (Array.isArray(ids)) {
            return ids.map(id => ({ type: 'Product', id }));
          }
          return ['Products'];
        },
      }),

      // Свежие данные товаров корзины по внутренним id (AD-108). Корзина хранит
      // только id и количество, остальное берёт отсюда. Не больше 100 id за
      // запрос — это потолок страницы API; разбивку делает refreshCart.
      getCartGoods: builder.query({
        query: (ids) => `/goods/?id__in=${ids.join(',')}&limit=${ids.length}`,
        transformResponse: (response) => response.results || [],
        keepUnusedDataFor: 0,
      }),

          // Получение всех товаров без лимита (для фильтров)
    getAllProductsNoLimit: builder.query({
      query: () => '/goods/',
      transformResponse: (response) => {
        return {
          data: response.results || [],
          count: response.count || 0,
        };
      },
      providesTags: ['AllProducts'],
    }),

    // Получение товаров по категории с пагинацией
    getProductsByCategory: builder.query({
      query: ({ categoryId, limit = 12, offset = 0 }) => {
        console.log(`Запрос товаров по категории id=${categoryId}, limit=${limit}, offset=${offset}`);
        return `/goods/?category_id=${categoryId}&limit=${limit}&offset=${offset}`;
      },
      transformResponse: (response) => {
        console.log('Ответ API товаров по категории:', response);
        return response;
      },
      providesTags: (result, error, params) => [{ type: 'products', id: params.categoryId }],
    }),

    // Поиск товаров
    searchProducts: builder.query({
      query: ({ searchText, categoryId = null, limit = 12, offset = 0 }) => {
        let url = `/goods/?title__icontains=${encodeURIComponent(searchText)}&limit=${limit}&offset=${offset}`;
        
        if (categoryId) {
          url += `&category_id=${categoryId}`;
        }
        
        console.log('Поиск товаров:', url);
        return url;
      },
      transformResponse: (response) => {
        console.log('Результаты поиска:', response);
        return response;
      },
      providesTags: ['SearchResults'],
    }),

    // Добавление товара
    addProduct: builder.mutation({
      query: (productData) => ({
        url: '/goods/',
        method: 'POST',
        body: productData,
      }),
      invalidatesTags: ['AllProducts', 'products'],
    }),

    // Обновление товара
    updateProduct: builder.mutation({
      query: ({ id, ...productData }) => ({
        url: `/goods/${id}/`,
        method: 'PUT',
        body: productData,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Product', id },
        'AllProducts',
        'products',
      ],
    }),

    // Удаление товара
    deleteProduct: builder.mutation({
      query: (id) => ({
        url: `/goods/${id}/`,
        method: 'DELETE',
      }),
      invalidatesTags: ['AllProducts', 'products'],
    }),

       // Получение связанных товаров (товары из той же категории)
       // Получение связанных товаров (товары из той же категории)
    getRelatedProducts: builder.query({
      query: (productId) => `/goods/${productId}/related/`,
      transformResponse: (response) => {
        console.log('Связанные товары:', response);
        // API возвращает { count, next, previous, results: [...] }
        // Преобразуем в формат { data: [...], count, next, previous }
        return {
          data: response.results || [],
          count: response.count || 0,
          next: response.next,
          previous: response.previous
        };
      },
      providesTags: ['RelatedProducts'],
    }),

  }),
});

export const {
  useGetAllProductsQuery,
  useGetAllProductsNoLimitQuery,
  useGetProductsByIdsQuery,
  useGetProductsByMultipleIdsQuery,
  useGetProductsByCategoryQuery,
  useSearchProductsQuery,
  useAddProductMutation,
  useUpdateProductMutation,
  useDeleteProductMutation,
  useGetRelatedProductsQuery
} = productsApi;