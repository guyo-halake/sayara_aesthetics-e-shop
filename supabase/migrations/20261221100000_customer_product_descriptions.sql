-- The first descriptions were internal notes ("not legible in the image", "pending confirmation").
-- Replaces only those notes. A description the shop has already rewritten is left alone.
update public.products as p
set description = v.description
from public.stores as s, (values
  ('Coach Pink Cherry-Charm Handbag', 'Pink patterned handbag with double top handles, a red cherry charm, a side tag and gold-tone hardware.'),
  ('Cream Tote and Stanley Tumbler Set', 'A tote with matching shoulder straps and decorative charms, paired with a handled tumbler with a lid and straw.'),
  ('Rhode Peptide Lip Tint Set - 4 Shades', 'Four squeeze-tube lip tints in muted rose, light pink, berry and deep brown. 10 ml each.'),
  ('Gift Bags, Boxes and Rose Bouquet', 'A red and orange rose bouquet arranged with matching gift bags and presentation boxes. Tell us the occasion and we will put it together for you.'),
  ('Sayara White Bottle', 'White Sayara skincare bottle with a metallic-toned top. Ask us on WhatsApp if you would like help choosing.'),
  ('Sayara Bio-Shroom Rejuvenating Serum', 'Bio-Shroom Rejuvenating Serum in an amber bottle with a dropper.'),
  ('Shangpree S-Energy Facial Mousse Cleanser', 'Shangpree S-Energy foaming facial cleanser in a pump bottle. 150 ml.'),
  ('Bright Eyes Hydrogel Eye Patches', 'Curved hydrogel patches made to sit under the eyes, in a single sachet.'),
  ('Sayara Green Jar', 'Pale green Sayara skincare jar with a white lid. Ask us on WhatsApp if you would like help choosing.'),
  ('Sayara Cleansing Mousse Tube', 'Sayara Cleansing Mousse in a handy squeeze tube.'),
  ('Sayara Face, Body & Hair Oil', 'One Sayara oil for face, body and hair, in a pump bottle.'),
  ('Sayara Oat Milk & Matcha Nourishing Mask', 'Oat Milk and Matcha Nourishing Mask in a green Sayara jar. 22 g.'),
  ('Sayara Cleansing Mousse Bottle', 'Sayara Cleansing Mousse in a white bottle with a light wood-tone cap.'),
  ('Sayara Pure Radiance Oil', 'Sayara Pure Radiance face oil in an amber dropper bottle.'),
  ('Sayara Pump Bottle', 'White Sayara skincare bottle with a pump. Ask us on WhatsApp if you would like help choosing.'),
  ('Alltogether Oil', 'Alltogether Oil. Ask us on WhatsApp how to use it.')
) as v(name, description)
where s.id = p.store_id
  and s.slug = 'sayara-aesthetics'
  and p.name = v.name
  and p.description ~* 'legible|pending confirmation|too small to read|not clear(ly visible)?|label shows|label identifies|pictured with';
