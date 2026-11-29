-- Sample restaurants and dishes for a fresh deployment (same catalogue as scripts/seed-demo-data.ps1).
-- Idempotent: rows are matched by name and only inserted when missing. Photos are added later in the Partner portal.

INSERT INTO restaurants (name, location, rating)
SELECT v.name, v.location, v.rating
FROM (VALUES
  ('Spice Garden',     'Vijayawada',              4.5),
  ('Napoli Wood Fire', 'Benz Circle, Vijayawada', 4.3),
  ('Burger Yard',      'MG Road, Vijayawada',     4.1),
  ('Dosa Darbar',      'Labbipet, Vijayawada',    4.6)
) AS v(name, location, rating)
WHERE NOT EXISTS (SELECT 1 FROM restaurants r WHERE r.name = v.name);

INSERT INTO menu_items (restaurant_id, name, description, price, available)
SELECT r.restaurant_id, v.dish, v.descr, v.price, true
FROM (VALUES
  ('Spice Garden',     'Hyderabadi Chicken Biryani', 'Long-grain basmati, dum-cooked with saffron and fried onions', 289),
  ('Spice Garden',     'Paneer Butter Masala',       'Cottage cheese in a rich tomato-cashew gravy',                 239),
  ('Spice Garden',     'Garlic Naan',                'Tandoor-baked flatbread brushed with garlic butter',            59),
  ('Spice Garden',     'Andhra Chilli Chicken',      'Fiery Guntur chilli tossed chicken',                           259),
  ('Spice Garden',     'Gulab Jamun (2 pcs)',        'Warm milk dumplings in rose-cardamom syrup',                    89),
  ('Napoli Wood Fire', 'Margherita Pizza',           'San Marzano tomato, fresh mozzarella, basil',                  349),
  ('Napoli Wood Fire', 'Farmhouse Pizza',            'Capsicum, onion, mushroom, sweet corn',                        399),
  ('Napoli Wood Fire', 'Penne Arrabbiata',           'Spicy tomato and garlic sauce',                                299),
  ('Napoli Wood Fire', 'Tiramisu',                   'Espresso-soaked ladyfingers, mascarpone',                      229),
  ('Burger Yard',      'Classic Smash Burger',       'Double patty, cheddar, house sauce',                           249),
  ('Burger Yard',      'Crispy Veg Burger',          'Potato-pea patty, lettuce, chipotle mayo',                     179),
  ('Burger Yard',      'Peri Peri Fries',            'Skin-on fries with peri peri dust',                            129),
  ('Burger Yard',      'Cold Coffee Shake',          'Thick blended coffee with ice cream',                          149),
  ('Dosa Darbar',      'Masala Dosa',                'Crisp rice crepe, potato masala, chutneys, sambar',            119),
  ('Dosa Darbar',      'Ghee Podi Idli',             'Mini idlis tossed in ghee and gunpowder',                       99),
  ('Dosa Darbar',      'Medu Vada (2 pcs)',          'Crispy lentil fritters',                                        79),
  ('Dosa Darbar',      'Filter Coffee',              'Traditional decoction with frothy milk',                        49)
) AS v(rest, dish, descr, price)
JOIN restaurants r ON r.name = v.rest
WHERE NOT EXISTS (SELECT 1 FROM menu_items m WHERE m.restaurant_id = r.restaurant_id AND m.name = v.dish);
