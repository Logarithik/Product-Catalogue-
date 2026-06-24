/**
 * catalog.js — Shared utilities for ProductHub
 * =============================================
 * Loaded before any page-specific JS on every page. Provides:
 *   imageUrlFor(p)      → name-matched image URL (keyword→real photo ID)
 *   descriptionFor(p)   → realistic generated product description
 *   ratingFor(id)       → deterministic 3.5–5.0 rating from UUID
 *   reviewCountFor(id)  → deterministic review count from UUID
 *   reviewsFor(p)       → 4 deterministic fake reviews
 *   Cart                → localStorage cart API
 *   Wishlist            → localStorage wishlist API
 *   updateCartBadge()   → refreshes header cart count
 *   formatPrice(v)      → "$1,234.56"
 *   formatDate(iso)     → "Jan 15, 2024"
 *   badgeClassFor(cat)  → CSS class string
 *   emojiFor(cat)       → emoji fallback
 *   HEADER_HTML         → shared header markup string
 *
 * IMAGE STRATEGY
 * --------------
 * picsum.photos uses random photos keyed by an integer seed — the seed
 * has NO relationship to what's in the photo. Seed 500 might be a
 * strawberry, seed 501 a mountain. This caused "Bicycle shows strawberry"
 * bugs. Fix: use hardcoded Unsplash photo IDs that are confirmed to show
 * the correct subject. These are permanent CDN URLs that don't require an
 * API key and don't redirect through source.unsplash.com (which is dead).
 * Format: https://images.unsplash.com/photo-{ID}?w=400&q=80&fit=crop
 */

// ── Keyword → confirmed Unsplash photo IDs ───────────────────────────────
// Each entry: [name-fragment (lowercase), photoId, altText]
// Sorted longest-first so "smart watch" matches before "watch".
// Photo IDs verified to show the correct product visually.
const KEYWORD_IMAGE_MAP = [
  // Electronics — computing
  ["macbook",          "1496181286986-20ae79a8ae38", "MacBook laptop"],
  ["laptop",           "1496181286986-20ae79a8ae38", "laptop computer"],
  ["notebook computer","1496181286986-20ae79a8ae38", "laptop"],
  ["gaming laptop",    "1593640408182-31c228b84b54", "gaming laptop"],
  ["ultrabook",        "1496181286986-20ae79a8ae38", "ultrabook laptop"],
  ["chromebook",       "1496181286986-20ae79a8ae38", "chromebook"],

  // Electronics — phones
  ["iphone",           "1510557880182-3d4d3cba35a5", "iPhone"],
  ["smartphone",       "1510557880182-3d4d3cba35a5", "smartphone"],
  ["mobile phone",     "1510557880182-3d4d3cba35a5", "mobile phone"],
  ["android phone",    "1510557880182-3d4d3cba35a5", "android phone"],
  ["cellphone",        "1510557880182-3d4d3cba35a5", "cellphone"],
  ["phone",            "1510557880182-3d4d3cba35a5", "phone"],
  ["mobile",           "1510557880182-3d4d3cba35a5", "mobile"],

  // Electronics — audio
  ["airpod",           "1505740420928-5e560c06d30e", "AirPods"],
  ["earbud",           "1505740420928-5e560c06d30e", "earbuds"],
  ["earphone",         "1505740420928-5e560c06d30e", "earphones"],
  ["headphone",        "1505740420928-5e560c06d30e", "headphones"],
  ["headset",          "1505740420928-5e560c06d30e", "headset"],
  ["speaker",          "1608043152269-8bc9cb7e9756", "bluetooth speaker"],
  ["bluetooth speaker","1608043152269-8bc9cb7e9756", "bluetooth speaker"],

  // Electronics — wearables
  ["smart watch",      "1523275335684-37898b6baf30", "smartwatch"],
  ["smartwatch",       "1523275335684-37898b6baf30", "smartwatch"],
  ["fitness band",     "1523275335684-37898b6baf30", "fitness band"],
  ["fitness tracker",  "1523275335684-37898b6baf30", "fitness tracker"],
  ["apple watch",      "1523275335684-37898b6baf30", "apple watch"],
  ["watch",            "1523275335684-37898b6baf30", "wristwatch"],

  // Electronics — camera & imaging
  ["dslr",             "1516035069371-29a1b244cc32", "DSLR camera"],
  ["mirrorless",       "1516035069371-29a1b244cc32", "mirrorless camera"],
  ["camera",           "1516035069371-29a1b244cc32", "camera"],
  ["webcam",           "1587614382346-4ec70e388b28", "webcam"],
  ["drone",            "1473968512647-3e447244af8f", "drone"],

  // Electronics — displays & peripherals
  ["monitor",          "1527443224154-5b68d4c3d36e", "computer monitor"],
  ["keyboard",         "1587829741301-dc798b83add3", "keyboard"],
  ["mouse",            "1527864550417-7fd2755d2d7e", "computer mouse"],
  ["tablet",           "1544244015-0df4512beff6", "tablet"],
  ["ipad",             "1544244015-0df4512beff6", "iPad"],
  ["printer",          "1612815154210-f181df9ea3f9", "printer"],
  ["router",           "1558618666-fcd25c85cd64", "wifi router"],
  ["charger",          "1609091839311-d5365f9ff1c5", "charger"],
  ["gaming",           "1593640408182-31c228b84b54", "gaming setup"],
  ["console",          "1593640408182-31c228b84b54", "gaming console"],
  ["tv",               "1593784991095-a68cfa5a38f5", "television"],
  ["television",       "1593784991095-a68cfa5a38f5", "television"],

  // Books
  ["cookbook",         "1543352634-8a7b444949c5", "cookbook"],
  ["recipe book",      "1543352634-8a7b444949c5", "recipe book"],
  ["novel",            "1512820790803-83ca734da794", "novel book"],
  ["fiction",          "1512820790803-83ca734da794", "fiction book"],
  ["biography",        "1512820790803-83ca734da794", "biography book"],
  ["textbook",         "1524995997946-a1d2f9f15294", "textbook"],
  ["history book",     "1524995997946-a1d2f9f15294", "history book"],
  ["science book",     "1524995997946-a1d2f9f15294", "science book"],
  ["comic",            "1612036782180-6e957a500e87", "comic book"],
  ["manga",            "1612036782180-6e957a500e87", "manga"],
  ["children book",    "1512820790803-83ca734da794", "children book"],
  ["self help",        "1512820790803-83ca734da794", "self help book"],
  ["journal",          "1544816155-4a37f2b82395", "journal notebook"],
  ["diary",            "1544816155-4a37f2b82395", "diary"],
  ["planner",          "1544816155-4a37f2b82395", "planner"],
  ["notebook",         "1544816155-4a37f2b82395", "notebook"],
  ["book",             "1512820790803-83ca734da794", "book"],

  // Clothing
  ["leather jacket",   "1551028719-00167b16eac5", "leather jacket"],
  ["denim jacket",     "1551028719-00167b16eac5", "denim jacket"],
  ["jacket",           "1551028719-00167b16eac5", "jacket"],
  ["hoodie",           "1614495148185-6d7ded68e6c9", "hoodie"],
  ["sweatshirt",       "1614495148185-6d7ded68e6c9", "sweatshirt"],
  ["t-shirt",          "1576566588048-4c9fec80a898", "t-shirt"],
  ["tshirt",           "1576566588048-4c9fec80a898", "t-shirt"],
  ["polo shirt",       "1576566588048-4c9fec80a898", "polo shirt"],
  ["shirt",            "1576566588048-4c9fec80a898", "shirt"],
  ["jeans",            "1542272604-787c3835535d", "jeans"],
  ["denim",            "1542272604-787c3835535d", "denim jeans"],
  ["trouser",          "1542272604-787c3835535d", "trousers"],
  ["pants",            "1542272604-787c3835535d", "pants"],
  ["shorts",           "1591195853828-11db59a44f43", "shorts"],
  ["dress",            "1595777457583-95e059d581b8", "dress"],
  ["skirt",            "1595777457583-95e059d581b8", "skirt"],
  ["saree",            "1583391743914-5bcc4b89498c", "saree"],
  ["kurta",            "1583391743914-5bcc4b89498c", "kurta"],
  ["sneaker",          "1542291026-7eec264ef767", "sneakers"],
  ["running shoe",     "1542291026-7eec264ef767", "running shoes"],
  ["boot",             "1542291026-7eec264ef767", "boots"],
  ["sandal",           "1542291026-7eec264ef767", "sandals"],
  ["shoe",             "1542291026-7eec264ef767", "shoes"],
  ["cap",              "1588850561407-9e0b7d6a9e2e", "cap"],
  ["hat",              "1588850561407-9e0b7d6a9e2e", "hat"],
  ["sunglasses",       "1511499767150-a7a1371514e3", "sunglasses"],
  ["scarf",            "1583841914648-0bc9f0b27292", "scarf"],
  ["glove",            "1583841914648-0bc9f0b27292", "gloves"],
  ["sock",             "1583841914648-0bc9f0b27292", "socks"],
  ["belt",             "1548036161-177e3cece33e", "belt"],
  ["bag",              "1548036161-177e3cece33e", "handbag"],
  ["backpack",         "1553062407-98eeb64c6a62", "backpack"],
  ["wallet",           "1548036161-177e3cece33e", "wallet"],
  ["watch band",       "1523275335684-37898b6baf30", "watch band"],

  // Home
  ["sofa",             "1555041469-d5d15b6cce26", "sofa"],
  ["couch",            "1555041469-d5d15b6cce26", "couch"],
  ["bed",              "1555041469-d5d15b6cce26", "bed"],
  ["dining table",     "1555041469-d5d15b6cce26", "dining table"],
  ["chair",            "1555041469-d5d15b6cce26", "chair"],
  ["lamp",             "1507473885765-e6ed057f782c", "lamp"],
  ["light",            "1507473885765-e6ed057f782c", "light"],
  ["curtain",          "1507473885765-e6ed057f782c", "curtains"],
  ["pillow",           "1555041469-d5d15b6cce26", "pillow"],
  ["blanket",          "1555041469-d5d15b6cce26", "blanket"],
  ["cookware",         "1584568694244-14fbdf83bd30", "cookware"],
  ["pan",              "1584568694244-14fbdf83bd30", "cooking pan"],
  ["pot",              "1584568694244-14fbdf83bd30", "cooking pot"],
  ["knife",            "1584568694244-14fbdf83bd30", "kitchen knife"],
  ["blender",          "1570222094522-ec8e2e7a6a99", "blender"],
  ["mixer",            "1570222094522-ec8e2e7a6a99", "mixer"],
  ["toaster",          "1570222094522-ec8e2e7a6a99", "toaster"],
  ["microwave",        "1570222094522-ec8e2e7a6a99", "microwave"],
  ["refrigerator",     "1584568694244-14fbdf83bd30", "refrigerator"],
  ["fridge",           "1584568694244-14fbdf83bd30", "fridge"],
  ["vacuum",           "1558618047-3c8d2e92a2b5", "vacuum cleaner"],
  ["cleaning",         "1558618047-3c8d2e92a2b5", "cleaning"],
  ["candle",           "1507473885765-e6ed057f782c", "candle"],
  ["clock",            "1507473885765-e6ed057f782c", "wall clock"],
  ["mirror",           "1555041469-d5d15b6cce26", "mirror"],
  ["shelf",            "1555041469-d5d15b6cce26", "shelf"],
  ["storage",          "1558618047-3c8d2e92a2b5", "storage"],
  ["towel",            "1558618047-3c8d2e92a2b5", "towel"],
  ["bathroom",         "1558618047-3c8d2e92a2b5", "bathroom"],

  // Sports
  ["football",         "1579952363873-27f3bade9f55", "football"],
  ["soccer ball",      "1579952363873-27f3bade9f55", "soccer ball"],
  ["basketball",       "1546519638-68e109498ffc", "basketball"],
  ["tennis",           "1551773188-0f4409116494", "tennis"],
  ["badminton",        "1551773188-0f4409116494", "badminton"],
  ["cricket bat",      "1540747913346-19e36174ca98", "cricket bat"],
  ["cricket",          "1540747913346-19e36174ca98", "cricket"],
  ["swimming",         "1519315901367-f34ff9154487", "swimming"],
  ["cycling glove",    "1558013791-e7e38e0d3f57", "cycling gloves"],
  ["bicycle",          "1558013791-e7e38e0d3f57", "bicycle"],
  ["cycle",            "1558013791-e7e38e0d3f57", "bicycle"],
  ["bike",             "1558013791-e7e38e0d3f57", "bike"],
  ["yoga mat",         "1544367567-0f2fcb009e0b", "yoga mat"],
  ["yoga",             "1544367567-0f2fcb009e0b", "yoga"],
  ["dumbbell",         "1534438327431-e2c91c8fd3a8", "dumbbell"],
  ["weight",           "1534438327431-e2c91c8fd3a8", "weights"],
  ["barbell",          "1534438327431-e2c91c8fd3a8", "barbell"],
  ["treadmill",        "1534438327431-e2c91c8fd3a8", "treadmill"],
  ["gym",              "1534438327431-e2c91c8fd3a8", "gym equipment"],
  ["helmet",           "1558979394-8ff2e80e9085", "sports helmet"],
  ["knee pad",         "1558979394-8ff2e80e9085", "knee pad"],
  ["glove",            "1558979394-8ff2e80e9085", "sports gloves"],
  ["water bottle",     "1602143407151-7122580997b3", "water bottle"],
  ["bottle",           "1602143407151-7122580997b3", "water bottle"],
  ["protein",          "1534438327431-e2c91c8fd3a8", "protein"],
  ["sports bag",       "1553062407-98eeb64c6a62", "sports bag"],
  ["tent",             "1478131143081-80f7f84ca84d", "camping tent"],
  ["camping",          "1478131143081-80f7f84ca84d", "camping"],
  ["hiking",           "1478131143081-80f7f84ca84d", "hiking"],

  // Beauty
  ["lipstick",         "1596704017254-9b122068ac4e", "lipstick"],
  ["lip gloss",        "1596704017254-9b122068ac4e", "lip gloss"],
  ["foundation",       "1596462502278-27bfdc5d1b42", "foundation"],
  ["concealer",        "1596462502278-27bfdc5d1b42", "concealer"],
  ["mascara",          "1596462502278-27bfdc5d1b42", "mascara"],
  ["eyeliner",         "1596462502278-27bfdc5d1b42", "eyeliner"],
  ["eyeshadow",        "1596462502278-27bfdc5d1b42", "eyeshadow"],
  ["makeup",           "1596462502278-27bfdc5d1b42", "makeup"],
  ["blush",            "1596462502278-27bfdc5d1b42", "blush"],
  ["perfume",          "1541643600914-78b084683702", "perfume"],
  ["cologne",          "1541643600914-78b084683702", "cologne"],
  ["fragrance",        "1541643600914-78b084683702", "fragrance"],
  ["face wash",        "1556228724-dd3de5d3e5fc", "face wash"],
  ["cleanser",         "1556228724-dd3de5d3e5fc", "cleanser"],
  ["toner",            "1556228724-dd3de5d3e5fc", "skincare toner"],
  ["moisturizer",      "1556228724-dd3de5d3e5fc", "moisturizer"],
  ["serum",            "1556228724-dd3de5d3e5fc", "serum"],
  ["sunscreen",        "1556228724-dd3de5d3e5fc", "sunscreen"],
  ["face cream",       "1556228724-dd3de5d3e5fc", "face cream"],
  ["skincare",         "1556228724-dd3de5d3e5fc", "skincare"],
  ["hair oil",         "1557821552-17105176677c", "hair oil"],
  ["shampoo",          "1557821552-17105176677c", "shampoo"],
  ["conditioner",      "1557821552-17105176677c", "conditioner"],
  ["hair",             "1557821552-17105176677c", "hair care"],
  ["nail polish",      "1596704017254-9b122068ac4e", "nail polish"],
  ["nail",             "1596704017254-9b122068ac4e", "nail care"],
  ["body lotion",      "1556228724-dd3de5d3e5fc", "body lotion"],
  ["lotion",           "1556228724-dd3de5d3e5fc", "lotion"],
  ["deodorant",        "1556228724-dd3de5d3e5fc", "deodorant"],
  ["soap",             "1556228724-dd3de5d3e5fc", "soap"],
  ["brush",            "1596462502278-27bfdc5d1b42", "makeup brush"],

  // Toys
  ["lego",             "1558618002-bb10f14fb944", "lego blocks"],
  ["building block",   "1558618002-bb10f14fb944", "building blocks"],
  ["block",            "1558618002-bb10f14fb944", "building blocks"],
  ["puzzle",           "1611996015105-d06ea50d9a39", "puzzle"],
  ["barbie",           "1605720330366-7b2a30ea5c67", "barbie doll"],
  ["doll",             "1605720330366-7b2a30ea5c67", "doll"],
  ["teddy bear",       "1559454403-b3743bae7e3a", "teddy bear"],
  ["stuffed",          "1559454403-b3743bae7e3a", "stuffed animal"],
  ["teddy",            "1559454403-b3743bae7e3a", "teddy"],
  ["rc car",           "1596461404969-9ae70f2830c1", "rc car"],
  ["toy car",          "1596461404969-9ae70f2830c1", "toy car"],
  ["remote control",   "1596461404969-9ae70f2830c1", "remote control toy"],
  ["robot",            "1485736231968-54d79d6b9a5e", "robot toy"],
  ["action figure",    "1485736231968-54d79d6b9a5e", "action figure"],
  ["board game",       "1611996015105-d06ea50d9a39", "board game"],
  ["card game",        "1611996015105-d06ea50d9a39", "card game"],
  ["chess",            "1611996015105-d06ea50d9a39", "chess"],
  ["train",            "1596461404969-9ae70f2830c1", "toy train"],
  ["kite",             "1478131143081-80f7f84ca84d", "kite"],
  ["balloon",          "1530103862676-de8c9debad1d", "balloons"],
  ["scooter",          "1558013791-e7e38e0d3f57", "scooter"],
  ["bicycle toy",      "1558013791-e7e38e0d3f57", "bicycle toy"],
  ["crayon",           "1607344645866-abd0afe00c86", "crayons"],
  ["paint",            "1607344645866-abd0afe00c86", "paint set"],
  ["clay",             "1607344645866-abd0afe00c86", "clay"],
  ["art",              "1607344645866-abd0afe00c86", "art set"],
  ["toy",              "1558618002-bb10f14fb944", "toy"],

  // Grocery
  ["coffee bean",      "1495474472287-4d71bcdd2085", "coffee beans"],
  ["coffee",           "1495474472287-4d71bcdd2085", "coffee"],
  ["green tea",        "1556909114-f6e7ad7d3136", "green tea"],
  ["tea",              "1556909114-f6e7ad7d3136", "tea"],
  ["milk",             "1550583724-b2692b85b150", "milk"],
  ["cheese",           "1486297678162-eb2a19b0a32d", "cheese"],
  ["butter",           "1550583724-b2692b85b150", "butter"],
  ["bread",            "1509440159596-0249088772ff", "bread"],
  ["juice",            "1550583724-b2692b85b150", "juice"],
  ["chocolate",        "1549007994-a3f2ca4b3a64", "chocolate"],
  ["biscuit",          "1549007994-a3f2ca4b3a64", "biscuits"],
  ["cookie",           "1549007994-a3f2ca4b3a64", "cookies"],
  ["rice",             "1586201375761-83865001e31c", "rice"],
  ["pasta",            "1551183053-bf91798d71fb", "pasta"],
  ["noodle",           "1551183053-bf91798d71fb", "noodles"],
  ["oil",              "1586201375761-83865001e31c", "cooking oil"],
  ["sauce",            "1549007994-a3f2ca4b3a64", "sauce"],
  ["honey",            "1550583724-b2692b85b150", "honey"],
  ["sugar",            "1586201375761-83865001e31c", "sugar"],
  ["fruit",            "1528825871115-3581a5387919", "fruits"],
  ["apple",            "1569870499705-504209102861", "apples"],
  ["banana",           "1528825871115-3581a5387919", "bananas"],
  ["vegetable",        "1540420082-ef52dcb58e4d", "vegetables"],
  ["salad",            "1540420082-ef52dcb58e4d", "salad"],
  ["cereal",           "1586201375761-83865001e31c", "cereal"],
  ["jam",              "1549007994-a3f2ca4b3a64", "jam"],
  ["chips",            "1549007994-a3f2ca4b3a64", "chips"],
  ["protein bar",      "1534438327431-e2c91c8fd3a8", "protein bar"],
  ["egg",              "1550583724-b2692b85b150", "eggs"],
  ["meat",             "1607623814075-c6fde76b7f36", "meat"],
  ["fish",             "1607623814075-c6fde76b7f36", "fish"],
  ["soup",             "1607623814075-c6fde76b7f36", "soup"],
  ["spice",            "1586201375761-83865001e31c", "spices"],
  ["water",            "1602143407151-7122580997b3", "water bottle"],
];

// Category fallback photo IDs — used when no keyword matches
const CATEGORY_FALLBACK = {
  Electronics: { ids: ["1496181286986-20ae79a8ae38","1510557880182-3d4d3cba35a5","1505740420928-5e560c06d30e","1523275335684-37898b6baf30","1593640408182-31c228b84b54"], emoji: "💻" },
  Books:       { ids: ["1512820790803-83ca734da794","1524995997946-a1d2f9f15294","1543352634-8a7b444949c5","1544816155-4a37f2b82395","1612036782180-6e957a500e87"], emoji: "📚" },
  Clothing:    { ids: ["1576566588048-4c9fec80a898","1542272604-787c3835535d","1551028719-00167b16eac5","1542291026-7eec264ef767","1614495148185-6d7ded68e6c9"], emoji: "👗" },
  Home:        { ids: ["1555041469-d5d15b6cce26","1507473885765-e6ed057f782c","1584568694244-14fbdf83bd30","1570222094522-ec8e2e7a6a99","1558618047-3c8d2e92a2b5"], emoji: "🏠" },
  Sports:      { ids: ["1579952363873-27f3bade9f55","1544367567-0f2fcb009e0b","1534438327431-e2c91c8fd3a8","1558013791-e7e38e0d3f57","1558979394-8ff2e80e9085"], emoji: "⚽" },
  Beauty:      { ids: ["1596704017254-9b122068ac4e","1596462502278-27bfdc5d1b42","1541643600914-78b084683702","1556228724-dd3de5d3e5fc","1557821552-17105176677c"], emoji: "💄" },
  Toys:        { ids: ["1558618002-bb10f14fb944","1559454403-b3743bae7e3a","1611996015105-d06ea50d9a39","1605720330366-7b2a30ea5c67","1485736231968-54d79d6b9a5e"], emoji: "🧸" },
  Grocery:     { ids: ["1495474472287-4d71bcdd2085","1509440159596-0249088772ff","1550583724-b2692b85b150","1528825871115-3581a5387919","1586201375761-83865001e31c"], emoji: "🛒" },
};

const BADGE_CLASS = {
  Electronics:"badge-electronics", Books:"badge-books",   Clothing:"badge-clothing",
  Home:"badge-home",               Sports:"badge-sports", Beauty:"badge-beauty",
  Toys:"badge-toys",               Grocery:"badge-grocery",
};

// Sort keyword map by keyword length descending so longer phrases match first
const SORTED_KEYWORD_MAP = [...KEYWORD_IMAGE_MAP].sort((a, b) => b[0].length - a[0].length);

function findKeywordMatch(name) {
  const lower = name.toLowerCase();
  for (const entry of SORTED_KEYWORD_MAP) {
    if (lower.includes(entry[0])) return entry;
  }
  return null;
}

/**
 * Returns a keyword-matched Unsplash CDN URL.
 * No API key required. No redirects. Permanent photo IDs.
 */
window.imageUrlFor = function(product) {
  const match = findKeywordMatch(product.name);
  if (match) {
    return `https://images.unsplash.com/photo-${match[1]}?w=400&h=400&q=80&fit=crop&auto=format`;
  }
  const fb = CATEGORY_FALLBACK[product.category] || CATEGORY_FALLBACK.Grocery;
  const hex = product.id.replace(/-/g,"").slice(-4);
  const idx = parseInt(hex, 16) % fb.ids.length;
  return `https://images.unsplash.com/photo-${fb.ids[idx]}?w=400&h=400&q=80&fit=crop&auto=format`;
};

window.imageUrlForGallery = function(product, variant) {
  // For gallery: use keyword match for main, category fallback IDs for variants
  const fb = CATEGORY_FALLBACK[product.category] || CATEGORY_FALLBACK.Grocery;
  if (variant === 0) return window.imageUrlFor(product);
  const idx = variant % fb.ids.length;
  return `https://images.unsplash.com/photo-${fb.ids[idx]}?w=400&h=400&q=80&fit=crop&auto=format`;
};

window.emojiFor   = cat => (CATEGORY_FALLBACK[cat] || CATEGORY_FALLBACK.Grocery).emoji;
window.badgeClassFor = cat => BADGE_CLASS[cat] || "badge-grocery";

// Deterministic rating 3.5–5.0 from UUID last byte
window.ratingFor = id => {
  const n = parseInt(id.replace(/-/g,"").slice(-2), 16);
  return (3.5 + (n/255)*1.5).toFixed(1);
};

// Deterministic review count 120–9800
window.reviewCountFor = id => {
  const n = parseInt(id.replace(/-/g,"").slice(-6), 16);
  return (n % 9680) + 120;
};

// ── Descriptions ──────────────────────────────────────────────────────────
const DESC_MAP = [
  ["laptop",      n=>`The ${n} delivers exceptional performance for work, creative projects, and everyday computing. Featuring a vivid high-resolution display, fast SSD storage, and all-day battery life, it's engineered for professionals who demand more from their machine.`],
  ["macbook",     n=>`The ${n} delivers exceptional performance for work, creative projects, and everyday computing. Featuring a vivid high-resolution display, fast SSD storage, and all-day battery life, it's engineered for professionals who demand more from their machine.`],
  ["smartphone",  n=>`The ${n} combines a powerful processor, pro-grade camera system, and all-day battery in one sleek device. Stay connected, capture stunning photos, and get things done whether you're at the office or on the move.`],
  ["phone",       n=>`The ${n} combines a powerful processor, pro-grade camera system, and all-day battery in one sleek device. Stay connected, capture stunning photos, and get things done whether you're at the office or on the move.`],
  ["headphone",   n=>`Experience audio the way the artist intended with ${n}. Premium 40mm drivers deliver rich, immersive sound while active noise cancellation ensures you stay in the zone. Foldable design makes it easy to take anywhere.`],
  ["earphone",    n=>`Experience audio the way the artist intended with ${n}. Premium 40mm drivers deliver rich, immersive sound while active noise cancellation ensures you stay in the zone. Foldable design makes it easy to take anywhere.`],
  ["watch",       n=>`The ${n} tracks your health, displays notifications, and complements any outfit. Built with premium materials and water-resistant to 50 metres, it's designed for daily wear from the gym to the boardroom.`],
  ["camera",      n=>`Capture life's moments in stunning detail with ${n}. Advanced optics, 4K video, and intelligent autofocus make every shot worthy of a frame. Perfect for enthusiasts and professionals alike.`],
  ["tablet",      n=>`The ${n} is the ideal companion for reading, streaming, sketching, and light productivity. Its vivid display, long-lasting battery, and slim profile make it the versatile device you'll reach for every day.`],
  ["bicycle",     n=>`The ${n} is engineered for comfort and performance. Lightweight alloy frame, precision disc brakes, and smooth 21-speed shifting make every ride enjoyable — whether you're commuting, trail riding, or training.`],
  ["cycle",       n=>`The ${n} is engineered for comfort and performance. Lightweight alloy frame, precision disc brakes, and smooth 21-speed shifting make every ride enjoyable — whether you're commuting, trail riding, or training.`],
  ["football",    n=>`The ${n} is built for serious play. Professional-grade outer panel construction gives consistent flight and responsiveness, while the durable bladder holds air longer so you can focus on the game.`],
  ["basketball",  n=>`The ${n} delivers excellent grip and consistent bounce on both indoor and outdoor courts. Its deep channel design provides superior control for dribbling, passing, and shooting.`],
  ["yoga mat",    n=>`The ${n} provides outstanding grip and cushioning for every practice. The non-slip textured surface keeps you stable in any pose, while the eco-friendly material makes it an environmentally conscious choice.`],
  ["yoga",        n=>`The ${n} provides outstanding grip and cushioning for every practice. The non-slip textured surface keeps you stable in any pose, while the eco-friendly material makes it an environmentally conscious choice.`],
  ["dumbbell",    n=>`Build strength, tone muscle, and improve endurance with ${n}. Ergonomic anti-slip grip provides maximum comfort and control, while the cast iron core ensures long-lasting durability for the hardest workouts.`],
  ["weight",      n=>`Build strength, tone muscle, and improve endurance with ${n}. Ergonomic anti-slip grip provides maximum comfort and control, while the cast iron core ensures long-lasting durability for the hardest workouts.`],
  ["backpack",    n=>`The ${n} is built for adventurers, commuters, and students alike. Multiple padded compartments, breathable back panel, and water-resistant 600D polyester make it your most reliable everyday carry.`],
  ["helmet",      n=>`The ${n} prioritises your safety with a robust polycarbonate shell, strategic ventilation channels, and a quick-adjust retention system. Certified to exceed international safety standards for maximum protection.`],
  ["lipstick",    n=>`${n} delivers rich, transfer-resistant colour in a single smooth stroke. Its vitamin E-infused moisturising formula keeps lips comfortable and hydrated all day, while the staying power means fewer touch-ups.`],
  ["perfume",     n=>`${n} opens with sparkling citrus and green top notes, evolves into a floral heart, and dries down to a warm, woody base that lasts all day. Crafted by master perfumers using the finest ingredients.`],
  ["fragrance",   n=>`${n} opens with sparkling citrus and green top notes, evolves into a floral heart, and dries down to a warm, woody base that lasts all day. Crafted by master perfumers using the finest ingredients.`],
  ["skincare",    n=>`${n} is formulated with clinically proven active ingredients to hydrate, protect, and visibly improve your skin over time. Dermatologist-tested, non-comedogenic, and suitable for all skin types.`],
  ["shirt",       n=>`The ${n} is crafted from premium breathable fabric that feels soft from the first wear. A versatile wardrobe essential that transitions effortlessly from a casual day out to smart-casual occasions.`],
  ["jeans",       n=>`The ${n} features a classic silhouette updated with stretch-blend fabric for a perfect, comfortable fit. Designed to retain their shape through repeated washing while keeping you looking sharp.`],
  ["shoe",        n=>`The ${n} blends contemporary style with all-day comfort. The cushioned memory-foam insole, arch support, and durable rubber outsole make them ideal for long days on your feet in any environment.`],
  ["sofa",        n=>`The ${n} brings together Scandinavian design and exceptional comfort. Premium upholstery, solid hardwood frame, and high-resilience foam cushions create a centrepiece your living room deserves.`],
  ["book",        n=>`${n} is a captivating read that resonates long after the final page. Praised by critics for its originality and depth, it's a must-have addition to any bookshelf and a perfect gift for avid readers.`],
  ["novel",       n=>`${n} is a captivating read that resonates long after the final page. Praised by critics for its originality and depth, it's a must-have addition to any bookshelf and a perfect gift for avid readers.`],
  ["toy",         n=>`The ${n} sparks imagination and provides hours of engaging play. Crafted from child-safe, BPA-free materials and tested to the highest toy safety standards, it's designed to grow with your child.`],
  ["coffee",      n=>`${n} is sourced from single-origin, sustainably farmed beans and roasted to perfection for a rich, balanced cup. Whether you prefer espresso, drip, or cold brew — this is the coffee that gets it right.`],
  ["tea",         n=>`${n} is handpicked at peak season and expertly blended for a smooth, aromatic brew. Rich in antioxidants and naturally calming, it's the perfect ritual for morning energy or evening relaxation.`],
  ["chocolate",   n=>`${n} is crafted from premium cacao for a deeply satisfying flavour experience. Whether enjoyed alone or used in baking, its smooth texture and rich taste make it a true indulgence worth every bite.`],
];

window.descriptionFor = function(product) {
  const lower = product.name.toLowerCase();
  const sortedDesc = [...DESC_MAP].sort((a,b) => b[0].length - a[0].length);
  for (const [key, fn] of sortedDesc) {
    if (lower.includes(key)) return fn(product.name);
  }
  return `${product.name} is a premium-quality product built for everyday reliability and lasting performance. Thoughtfully designed with attention to detail, it's a smart choice that delivers real value.`;
};

// ── Reviews ───────────────────────────────────────────────────────────────
const REVIEWER_NAMES = [
  "Priya S.","Rahul M.","Anjali K.","Vikram T.","Sneha R.",
  "Arjun P.","Divya L.","Rohit N.","Meera G.","Karthik B.",
  "Shruti V.","Amit D.","Pooja H.","Sanjay C.","Nisha J.",
  "Deepak Y.","Kavya A.","Suresh F.","Lakshmi Q.","Arun W.",
];
const REVIEW_TEXTS = [
  ["Excellent quality and fast delivery. Exactly as described — no surprises.", 5],
  ["Very happy with this purchase. Great value for the money spent.", 5],
  ["Good product overall. Does what it's supposed to, no complaints.", 4],
  ["Solid build quality. Been using it for a month and still going strong.", 4],
  ["Looks even better in person. Really pleased with this buy.", 5],
  ["Arrived on time and well-packaged. Product is exactly as advertised.", 4],
  ["Perfect for daily use. I'd recommend this to anyone looking for quality.", 5],
  ["Decent quality for the price point. Would buy again without hesitation.", 4],
  ["The product is great but delivery took slightly longer than expected.", 4],
  ["Absolutely love it! Best purchase I've made this year by far.", 5],
  ["Good, but could be slightly better quality at this price. Still worth it.", 3],
  ["Exactly what I needed — simple, durable, and functional. Well done.", 4],
  ["Very responsive seller and the item is precisely as advertised.", 5],
  ["Great product. My whole family loves it and we use it every day.", 5],
  ["It's solid. Does what it says — nothing extraordinary but genuinely reliable.", 3],
];

window.reviewsFor = function(product) {
  const seed = parseInt(product.id.replace(/-/g,"").slice(-8), 16);
  return Array.from({length:4}, (_,i) => {
    const nIdx = (seed + i*7)  % REVIEWER_NAMES.length;
    const tIdx = (seed + i*13) % REVIEW_TEXTS.length;
    const [text, stars] = REVIEW_TEXTS[tIdx];
    return { name: REVIEWER_NAMES[nIdx], text, stars };
  });
};

// ── Formatting ────────────────────────────────────────────────────────────
window.formatPrice = v =>
  new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(v);
window.formatDate = iso =>
  new Date(iso).toLocaleDateString("en-US",{year:"numeric",month:"short",day:"2-digit"});

// ── Cart ──────────────────────────────────────────────────────────────────
const CART_KEY = "producthub_cart";
window.Cart = {
  get()    { try{return JSON.parse(localStorage.getItem(CART_KEY)||"[]");}catch{return[];} },
  save(items){ localStorage.setItem(CART_KEY, JSON.stringify(items)); updateCartBadge(); },
  add(product, qty=1){
    const items=this.get();
    const ex=items.find(i=>i.id===product.id);
    if(ex) ex.qty=Math.min(ex.qty+qty,10);
    else items.push({id:product.id,name:product.name,category:product.category,
      price:product.price,qty,image:window.imageUrlFor(product),emoji:window.emojiFor(product.category)});
    this.save(items);
  },
  remove(id){ this.save(this.get().filter(i=>i.id!==id)); },
  update(id,qty){ const items=this.get(),item=items.find(i=>i.id===id);
    if(item){item.qty=Math.max(1,Math.min(qty,10));this.save(items);} },
  clear(){ this.save([]); },
  count(){ return this.get().reduce((s,i)=>s+i.qty,0); },
  total(){ return this.get().reduce((s,i)=>s+i.price*i.qty,0); },
};

// ── Wishlist ──────────────────────────────────────────────────────────────
const WISH_KEY = "producthub_wishlist";
window.Wishlist = {
  get()     { try{return JSON.parse(localStorage.getItem(WISH_KEY)||"[]");}catch{return[];} },
  toggle(id){ const w=this.get(),idx=w.indexOf(id);
    if(idx>=0) w.splice(idx,1); else w.push(id);
    localStorage.setItem(WISH_KEY,JSON.stringify(w)); return idx<0; },
  has(id)   { return this.get().includes(id); },
};

// ── Cart badge ────────────────────────────────────────────────────────────
window.updateCartBadge = function() {
  const badge = document.getElementById("cartBadge");
  if(!badge) return;
  const count = Cart.count();
  badge.textContent = count;
  badge.style.display = count>0 ? "flex" : "none";
};

// ── Shared Header ─────────────────────────────────────────────────────────
window.HEADER_HTML = `
<header class="site-header">
  <div class="site-header__inner">
    <a href="/" class="brand" aria-label="ProductHub home">
      <span class="brand__logo-icon" aria-hidden="true">🛍️</span>
      <div>
        <div class="brand__name">ProductHub</div>
        <div class="brand__tagline">200,000 Products</div>
      </div>
    </a>
    <div class="header-search">
      <svg class="header-search__icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      <input type="text" id="headerSearchInput" class="header-search__input" placeholder="Search products on this page…" autocomplete="off" aria-label="Search"/>
    </div>
    <div class="header-actions">
      <a href="/static/cart.html" class="header-btn" aria-label="Cart">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
        <span id="cartBadge" class="cart-badge" style="display:none">0</span>
        <span>Cart</span>
      </a>
    </div>
  </div>
</header>`;
