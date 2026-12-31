import 'dotenv/config';
import { db } from '../config/database.js';
import { auth } from '../lib/auth.js';
import { newId } from '../utils/ids.js';

const categories = [
  { name: 'Wedding Catering', description: 'Thoughtful menus for ceremonies, receptions and celebrations.', image: 'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?w=800' },
  { name: 'Corporate Catering', description: 'Polished dining for meetings, launches and company events.', image: 'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?w=800' },
  { name: 'Birthday Celebrations', description: 'Joyful party spreads for birthdays and special milestones.', image: 'https://images.unsplash.com/photo-1464349095431-e9a21285b5f3?w=800' },
  { name: 'Outdoor Events', description: 'Crowd-friendly menus for garden parties and open-air occasions.', image: 'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?w=800' },
  { name: 'Family Gatherings', description: 'Comforting food for reunions, anniversaries and intimate moments.', image: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800' },
];
const categoryDocs = [];
for (const category of categories) {
  const slug = category.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  let doc = await db.collection('categories').findOne({ slug });
  if (!doc) {
    doc = { _id: newId(), ...category, slug, active: true, createdAt: new Date() };
    await db.collection('categories').insertOne(doc);
  }
  categoryDocs.push(doc);
}

const demoPackages = [
  ['The Garden Table', 850, 40, 0, 'A generous, seasonal menu designed for outdoor celebrations and relaxed family events.', 'https://images.unsplash.com/photo-1555244162-803834f70033?w=1200', [
    ['Garden chicken roast', 'Herb-marinated chicken with a delicate roast finish.', 'Main Course'], ['Saffron pulao', 'Fragrant basmati rice with saffron and toasted nuts.', 'Main Course'], ['Crispy vegetable bites', 'Golden seasonal vegetables with house dip.', 'Appetizer'], ['Caramel custard', 'Silky baked custard with caramel.', 'Dessert'],
  ]],
  ['The Wedding Edit', 1450, 100, 0, 'A refined multi-course menu for a day worth remembering, with crowd-pleasing classics.', 'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?w=1200', [
    ['Beef rezala', 'Slow-cooked beef in a rich aromatic gravy.', 'Main Course'], ['Chicken tikka', 'Char-grilled chicken with smoky spices.', 'Appetizer'], ['Kacchi biryani', 'Layered basmati rice with tender meat and warm spices.', 'Main Course'], ['Zarda', 'Traditional sweet rice with nuts and raisins.', 'Dessert'],
  ]],
  ['Boardroom Lunch', 690, 20, 1, 'A crisp and convenient lunch service for productive meetings, workshops and team gatherings.', 'https://images.unsplash.com/photo-1547592180-85f173990554?w=1200', [
    ['Grilled chicken sandwich', 'Freshly prepared sandwich with greens.', 'Main Course'], ['Garden salad', 'Seasonal vegetables with citrus dressing.', 'Appetizer'], ['Mini brownie', 'Rich chocolate brownie bites.', 'Dessert'], ['Lemon mint cooler', 'Refreshing lemon and mint drink.', 'Beverage'],
  ]],
  ['Little Moments', 560, 25, 2, 'A colourful birthday spread with familiar favourites, sweet treats and easy-to-love flavours.', 'https://images.unsplash.com/photo-1558301211-0d8c8ddee6ec?w=1200', [
    ['Mini chicken sliders', 'Soft buns with tender chicken and house sauce.', 'Appetizer'], ['Creamy pasta', 'Pasta tossed in a mild creamy sauce.', 'Main Course'], ['Chocolate cupcake', 'Moist cupcake with chocolate frosting.', 'Dessert'], ['Fruit punch', 'A bright seasonal fruit drink.', 'Beverage'],
  ]],
  ['The Riverside Feast', 990, 50, 3, 'A lively outdoor menu with generous mains and fresh sides that travel beautifully.', 'https://images.unsplash.com/photo-1528605248644-14dd04022da1?w=1200', [
    ['BBQ chicken', 'Smoky grilled chicken with a tangy glaze.', 'Main Course'], ['Beef tehari', 'Traditional rice and beef with fragrant spices.', 'Main Course'], ['Chickpea chaat', 'Tangy chickpeas with herbs and crisp toppings.', 'Appetizer'], ['Firni cups', 'Chilled rice pudding with cardamom.', 'Dessert'],
  ]],
  ['Homecoming Spread', 740, 30, 4, 'A warm, comforting menu for reunions and the people who make a place feel like home.', 'https://images.unsplash.com/photo-1547592180-85f173990554?w=1200', [
    ['Chicken roast', 'Classic celebration-style chicken roast.', 'Main Course'], ['Vegetable khichuri', 'Comforting rice and lentils with seasonal vegetables.', 'Main Course'], ['Shami kebab', 'Pan-seared lentil and meat patties.', 'Appetizer'], ['Jorda', 'Sweet aromatic rice with nuts.', 'Dessert'],
  ]],
];
let managerId = 'demo-manager';
if (process.env.SEED_MANAGER_EMAIL && process.env.SEED_MANAGER_PASSWORD) {
  let manager = await db.collection('user').findOne({ email: process.env.SEED_MANAGER_EMAIL });
  if (!manager) {
    try { await auth.api.signUpEmail({ body: { name: 'CaterPro Demo Kitchen', email: process.env.SEED_MANAGER_EMAIL, password: process.env.SEED_MANAGER_PASSWORD } }); }
    catch (error) { if (!String(error.message).toLowerCase().includes('already')) throw error; }
    manager = await db.collection('user').findOne({ email: process.env.SEED_MANAGER_EMAIL });
  }
  if (manager) {
    managerId = String(manager._id || manager.id);
    await db.collection('user').updateOne({ _id: manager._id }, { $set: { role: 'manager', businessName: 'CaterPro Demo Kitchen', businessDescription: 'A sample catering partner serving thoughtful menus for memorable events.', phone: '+880 1700-000000', address: 'Chattogram, Bangladesh', isActive: true } });
  }
}

for (let i = 0; i < demoPackages.length; i += 1) {
  const [name, pricePerPerson, minGuests, categoryIndex, description, image, menu] = demoPackages[i];
  const existing = await db.collection('packages').findOne({ name, managerId });
  if (existing) continue;
  await db.collection('packages').insertOne({
    _id: newId(), name, description, image,
    categoryId: categoryDocs[categoryIndex]._id, categoryName: categoryDocs[categoryIndex].name,
    pricePerPerson, minGuests,
    menuItems: menu.map(([itemName, itemDescription, category]) => ({ id: newId(), name: itemName, description: itemDescription, category, image: '' })),
    additionalInfo: 'Serving and setup details are finalized with the catering manager after confirmation. All pricing is fixed per person.',
    status: 'published', featured: i < 3, managerId,
    managerName: 'CaterPro Demo Kitchen', bookingsCount: 0,
    createdAt: new Date(), updatedAt: new Date(),
  });
}

if (process.env.SEED_ADMIN_EMAIL && process.env.SEED_ADMIN_PASSWORD) {
  let admin = await db.collection('user').findOne({ email: process.env.SEED_ADMIN_EMAIL });
  // If the admin email is not already used by the manager account, provision it with Better Auth.
  if (!admin) {
    try { await auth.api.signUpEmail({ body: { name: 'CaterPro Administrator', email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD } }); }
    catch (error) { if (!String(error.message).toLowerCase().includes('already')) throw error; }
    admin = await db.collection('user').findOne({ email: process.env.SEED_ADMIN_EMAIL });
  }
  if (admin) await db.collection('user').updateOne({ _id: admin._id }, { $set: { role: 'admin', isActive: true } });
}

console.log(`Seed complete. ${categoryDocs.length} categories are ready. ${demoPackages.length} sample packages are available.`);
console.log('Set SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD to provision the first admin account.');
process.exit(0);
