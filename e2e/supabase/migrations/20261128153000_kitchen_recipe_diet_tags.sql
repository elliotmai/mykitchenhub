set check_function_bodies = off;
-- Every recipe is labelled, from its ingredients, with the meat it holds and
-- the common allergens it is free of, so the recipe list's tag filter (which
-- keeps recipes having ALL the chosen tags) can answer "chicken, no dairy" or
-- "egg-free and nut-free".
--
--   meat:      beef, pork, poultry, fish, shellfish, lamb, or "no meat"
--   allergens: dairy-free, egg-free, gluten-free, nut-free (tree nuts and
--              peanuts), soy-free, sesame-free
--
-- These tags belong to the database: they are worked out again whenever a
-- recipe is saved, so hand-added or hand-removed copies of them don't stick.
-- Matching is by keyword, so it is a guide, not an allergy guarantee.

create or replace function kitchen.diet_tag_names() returns text[]
language sql immutable set search_path = '' as $$
  select array['beef','pork','poultry','fish','shellfish','lamb','no meat',
               'dairy-free','egg-free','gluten-free','nut-free','soy-free','sesame-free']
$$;

create or replace function kitchen.recipe_diet_tags(ingredients jsonb) returns text[]
language plpgsql immutable set search_path = '' as $$
declare
  item jsonb;
  t text;
  has text[] := '{}';
  meat text[];
  out text[] := '{}';
begin
  if jsonb_typeof(ingredients) <> 'array' or jsonb_array_length(ingredients) = 0 then
    return out;
  end if;

  for item in select * from jsonb_array_elements(ingredients) loop
    t := lower(case jsonb_typeof(item)
                 when 'string' then item #>> '{}'
                 when 'object' then coalesce(nullif(item ->> 'text', ''), item ->> 'name', '')
                 else '' end);
    t := regexp_replace(t, '[’'']', '', 'g');
    -- "Sauce: 1 tbsp butter" — the group name before the colon isn't an ingredient.
    if t ~ '^[^:]{1,60}:\s*\S' then t := regexp_replace(t, '^[^:]{1,60}:\s*', ''); end if;
    -- "chicken or vegetable broth" leaves the choice to the cook.
    t := regexp_replace(t, '(vegetable|veggie) (broth |stock )?(or|/) chicken|chicken (broth |stock )?(or|/|- or) ?(vegetable|veggie)|- or vegetable', 'vegetable', 'g');
    if t = '' then continue; end if;

    -- Meat
    if t ~ '\m(beef|steaks?|ground chuck|chuck roast|brisket|sirloin|rib ?eye|short ribs?|veal|corned beef|prime rib|flank|skirt steak|tri-tip|pastrami|oxtail|hamburger meat|ground round)\M'
       and t !~ '\mbeefsteak tomato' then
      has := array_append(has, 'beef');
    end if;
    if t ~ '\m(pork|bacon|ham|hams|prosciutto|pancetta|chorizo|salami|pepperoni|kielbasa|hot dogs?|bratwurst|brats|lard|spare ?ribs|baby back|carnitas|guanciale|andouille|sausages?|bacon bits)\M'
       and t !~ '\m(turkey|chicken|beef|veggie|vegan|plant-based) (bacon|sausages?|ham|pepperoni|hot dogs?|kielbasa)' then
      has := array_append(has, 'pork');
    end if;
    if t ~ '\m(chicken|turkey|duck|goose|cornish (game )?hens?|game hens?)\M' then
      has := array_append(has, 'poultry');
    end if;
    if t ~ '\m(fish|salmon|tuna|tilapia|cod|halibut|trout|anchov(y|ies)|sardines?|mackerel|haddock|catfish|mahi|swordfish|snapper|sea bass|pollock|flounder|lox|bonito|surimi)\M'
       and t !~ '\m(goldfish|swedish fish)\M' then
      has := array_append(has, 'fish');
    end if;
    if t ~ '\m(shrimp|prawns?|crab|crabmeat|lobster|scallops?|clams?|mussels?|oysters?|crawfish|crayfish|langostinos?|calamari|squid|octopus)\M'
       and t !~ '\m(scalloped|crab apples?)\M' then
      has := array_append(has, 'shellfish');
    end if;
    if t ~ '\m(lamb|mutton)\M' and t !~ '\mlambs? lettuce' then
      has := array_append(has, 'lamb');
    end if;

    -- Dairy (remove the look-alikes first)
    if regexp_replace(t, '(peanut|almond|cashew|apple|nut|seed|sunflower|cocoa|vegan|plant-based|dairy-free) butter|butternut|buttercup|(coconut|almond|oat|soy|rice|cashew|hemp|plant-based|dairy-free|non-?dairy) (milk|cream|yogurt|cheese|creamer)|cream of (tartar|coconut)|cheesecloth|milk-free|dairy-free|non-?dairy', '', 'g')
         ~ '(\mbutter|\mmilk\M|\mcream\M|\mcreamer\M|\mcheese|cheddar|mozzarella|parmesan|parmigiano|ricotta|yogh?urt|ghee|\mwhey\M|casein|half[- ]and[- ]half|kefir|paneer|\mfeta\M|gouda|\mbrie\M|provolone|\mjack\M|colby|asiago|romano|gruyere|mascarpone|queso|velveeta|custard|eggnog|alfredo|\mranch\M|nutella|chocolate chips|milk chocolate|white chocolate|caramels?|pudding mix|whipped topping|cool whip|tzatziki|cream cheese)' then
      has := array_append(has, 'dairy');
    end if;

    -- Eggs
    if regexp_replace(t, 'egg-free|eggless|egg replacer|vegan mayo|veganaise|alternative mayonnaise', '', 'g')
         ~ '\m(eggs?|egg whites?|yolks?|mayonnaise|mayo|meringue|eggnog|aioli|egg noodles)\M' then
      has := array_append(has, 'egg');
    end if;

    -- Gluten
    if regexp_replace(t, '(almond|coconut|rice|corn|tapioca|potato|chickpea|cassava|oat|sorghum|millet|quinoa|buckwheat|gluten-free|gf)( \w+)? flour|bread machine|gluten-free|\mgf\M|buckwheat|rice noodles|glass noodles|cellophane noodles|rice vermicelli|corn tortillas?|tamari|cornstarch|cream of tartar|rice paper|corn chex|rice chex|cornmeal|everything bagel seasoning', '', 'g')
         ~ '\m(flour|bread|breads|breadcrumbs|bread crumbs|panko|pasta|spaghetti|macaroni|noodles|penne|fettuccine|linguine|lasagna|orzo|couscous|tortellini|tortelloni|ravioli|gnocchi|rigatoni|ziti|udon|ramen|lo mein|wheat|bulgur|barley|rye|semolina|farro|spelt|seitan|soy sauce|teriyaki|hoisin|tortillas?|pita|bagels?|croutons|crackers|graham|cookies?|breadsticks|gravy mix|cream of (mushroom|chicken|celery)|biscuits?|bisquick|baking mix|pie crust|pie shell|puff pastry|phyllo|filo|wonton|wrappers|cake mix|brownie mix|pizza dough|pizza crust|crescent rolls?|buns?|rolls|pretzels?|beer|malt|stuffing mix|cornbread mix|muffin mix|pancake mix|chow mein|ritz|saltines|oreos?|pound cake|ladyfingers|dumplings?|egg noodles|pelmeni|pierogi|vital wheat gluten)\M' then
      has := array_append(has, 'gluten');
    end if;

    -- Tree nuts and peanuts
    if regexp_replace(t, 'nutmeg|butternut|water chestnuts?|coconut|doughnuts?|donuts?|nut-free|nutritional yeast|pine nut-free', '', 'g')
         ~ '\m(almonds?|almond|walnuts?|pecans?|cashews?|pistachios?|hazelnuts?|macadamias?|pine nuts|brazil nuts|chestnuts|peanuts?|peanut|nutella|praline|marzipan|amaretto|frangelico|nuts|nut)\M' then
      has := array_append(has, 'nut');
    end if;

    -- Soy
    if regexp_replace(t, 'soybean oil|soy-free', '', 'g')
         ~ '\m(soy|soya|soybeans?|tofu|edamame|miso|tempeh|tamari|teriyaki|hoisin|ponzu)\M' then
      has := array_append(has, 'soy');
    end if;

    -- Sesame
    if t ~ '\m(sesame|tahini|hummus|furikake|benne|zaatar|za atar|halva)\M' then
      has := array_append(has, 'sesame');
    end if;
  end loop;

  meat := array(select m from unnest(array['beef','pork','poultry','fish','shellfish','lamb']) m where m = any(has));
  out := meat;
  if cardinality(meat) = 0 then out := array_append(out, 'no meat'); end if;
  if not 'dairy'  = any(has) then out := array_append(out, 'dairy-free'); end if;
  if not 'egg'    = any(has) then out := array_append(out, 'egg-free'); end if;
  if not 'gluten' = any(has) then out := array_append(out, 'gluten-free'); end if;
  if not 'nut'    = any(has) then out := array_append(out, 'nut-free'); end if;
  if not 'soy'    = any(has) then out := array_append(out, 'soy-free'); end if;
  if not 'sesame' = any(has) then out := array_append(out, 'sesame-free'); end if;
  return out;
end $$;

-- A recipe's tags with the diet tags worked out again from its ingredients.
create or replace function kitchen.with_diet_tags(data jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select data || jsonb_build_object('tags', (
    select coalesce(jsonb_agg(distinct t order by t), '[]'::jsonb) from (
      select lower(btrim(x)) t
      from jsonb_array_elements_text(case when jsonb_typeof(data -> 'tags') = 'array' then data -> 'tags' else '[]' end) x
      where lower(btrim(x)) <> all (kitchen.diet_tag_names()) and btrim(x) <> ''
      union all
      select unnest(kitchen.recipe_diet_tags(data -> 'ingredients'))
    ) a))
$$;

create or replace function kitchen.on_recipe_diet_tags() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.path ~ '^recipes/[^/]+$' and jsonb_typeof(new.data -> 'ingredients') = 'array' then
    new.data := kitchen.with_diet_tags(new.data);
  end if;
  return new;
end $$;

revoke execute on function kitchen.on_recipe_diet_tags() from public, anon, authenticated;

drop trigger if exists recipe_diet_tags on kitchen.docs;
create trigger recipe_diet_tags before insert or update of data on kitchen.docs
  for each row execute function kitchen.on_recipe_diet_tags();

-- Once: label every recipe already in the library.
update kitchen.docs set data = kitchen.with_diet_tags(data)
where path ~ '^recipes/[^/]+$' and jsonb_typeof(data -> 'ingredients') = 'array';
