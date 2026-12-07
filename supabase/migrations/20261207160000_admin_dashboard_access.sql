drop policy if exists "Store members read WhatsApp conversations"
  on public.whatsapp_conversations;
create policy "Store members read WhatsApp conversations"
  on public.whatsapp_conversations for select to authenticated
  using (public.is_store_member(store_id));

grant select, insert, update on public.whatsapp_conversations to authenticated;
grant select, insert on public.whatsapp_messages to authenticated;
