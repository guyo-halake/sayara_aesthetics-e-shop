-- Every WhatsApp the shop sends a customer is also sent to the shop's admin
-- WhatsApp, headed with who it went to. The admin number is
-- stores.settings.admin_whatsapp if set, otherwise the shop WhatsApp number
-- (Shop & identity). Safe to re-run.
create or replace function public.queue_customer_message(
  p_store_id uuid, p_event text, p_phone text, p_email text, p_values jsonb,
  p_order_id uuid default null, p_customer_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_template public.message_templates;
  v_store public.stores;
  v_values jsonb;
  v_recipient text;
  v_admin text;
  v_body text;
  v_label text;
  v_count integer := 0;
begin
  select * into v_store from public.stores where id = p_store_id;
  if not found then return 0; end if;
  -- Each order gets each message once, even if a stage is set back and forth.
  if p_order_id is not null and exists (
    select 1 from public.message_outbox m where m.order_id = p_order_id and m.event = p_event
  ) then
    return 0;
  end if;

  v_values := jsonb_build_object(
    'shop', v_store.name,
    'shop_link', coalesce(nullif(v_store.settings ->> 'site_url', ''), 'https://sayaraaesthetics.azurewebsites.net')
  ) || coalesce(p_values, '{}'::jsonb);

  v_admin := public.normalize_kenyan_phone(coalesce(
    nullif(btrim(v_store.settings ->> 'admin_whatsapp'), ''), v_store.whatsapp_phone, v_store.phone));
  v_label := case p_event
    when 'welcome' then 'New customer account'
    when 'order_received' then 'New order'
    when 'order_confirmed' then 'Order confirmed'
    when 'order_packaging' then 'Order being packed'
    when 'order_on_the_way' then 'Order on the way'
    when 'order_delivered' then 'Order delivered'
    when 'order_cancelled' then 'Order cancelled'
    when 'payment_received' then 'Payment received'
    else initcap(replace(p_event, '_', ' '))
  end;

  for v_template in
    select * from public.message_templates t
    where t.store_id = p_store_id and t.event = p_event and t.enabled
    order by t.channel
  loop
    v_recipient := case v_template.channel
      when 'whatsapp' then public.normalize_kenyan_phone(p_phone)
      else nullif(lower(btrim(coalesce(p_email, ''))), '')
    end;
    v_body := public.fill_message(v_template.body, v_values);

    if v_recipient is not null then
      insert into public.message_outbox (store_id, event, channel, recipient, subject, body, order_id, customer_id)
      values (p_store_id, p_event, v_template.channel, v_recipient,
        public.fill_message(v_template.subject, v_values), v_body, p_order_id, p_customer_id);
      v_count := v_count + 1;
    end if;

    if v_template.channel = 'whatsapp' and v_admin is not null
       and v_admin is distinct from v_recipient then
      insert into public.message_outbox (store_id, event, channel, recipient, subject, body, order_id, customer_id)
      values (p_store_id, p_event, 'whatsapp', v_admin, '',
        '🔔 ' || v_label || coalesce(' · ' || nullif(v_values ->> 'order_number', ''), '') || E'\n'
          || 'Customer: ' || coalesce(nullif(v_values ->> 'name', ''), nullif(v_values ->> 'first_name', ''), 'Customer')
          || coalesce(' · ' || nullif(btrim(coalesce(p_phone, '')), ''), '')
          || coalesce(' · ' || nullif(btrim(coalesce(v_values ->> 'total', '')), ''), '')
          || E'\n\nThey were sent:\n' || v_body,
        p_order_id, null);
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.queue_customer_message(uuid, text, text, text, jsonb, uuid, uuid) from public, anon, authenticated;
