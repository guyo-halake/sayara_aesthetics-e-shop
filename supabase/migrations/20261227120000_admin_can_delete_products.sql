-- Admins could add and edit products but there was no delete rule, so a delete
-- quietly removed nothing. Store members may now delete their own store's products.
-- Order lines keep their copy (order_items.product_id is set to null); photos,
-- stock history, reviews and recommendations go with the product.
drop policy if exists "Store members delete products" on public.products;
create policy "Store members delete products"
  on public.products for delete
  to authenticated
  using (public.is_store_member(store_id));
