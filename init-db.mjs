import initSqlJs from "sql.js";
import fs from "fs";
import path from "path";

const dataDir = path.resolve(process.cwd(), "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.resolve(dataDir, "snake-lab.db");

const SQL = await initSqlJs();
let db;
let isNew = false;

if (fs.existsSync(dbPath)) {
  const buffer = fs.readFileSync(dbPath);
  db = new SQL.Database(buffer);
  console.log("Loaded existing database.");
} else {
  db = new SQL.Database();
  isNew = true;
  console.log("Created new database.");
}

db.run(`CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_snapshot TEXT NOT NULL,
  shipping_snapshot TEXT NOT NULL,
  items TEXT NOT NULL,
  subtotal REAL NOT NULL,
  total REAL NOT NULL,
  payment_method TEXT NOT NULL,
  idempotency_key TEXT UNIQUE NOT NULL,
  status TEXT DEFAULT 'pending',
  shipping_info TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
)`);

db.run(`CREATE TABLE IF NOT EXISTS custom_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  email TEXT NOT NULL,
  notes TEXT,
  files TEXT,
  status TEXT DEFAULT 'recibida',
  quote_amount REAL,
  shipping_info TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
)`);

db.run(`CREATE TABLE IF NOT EXISTS request_replies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER,
  message TEXT,
  amount REAL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (request_id) REFERENCES custom_requests(id)
)`);

db.run(`CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
)`);

db.run(`CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  price REAL NOT NULL DEFAULT 0,
  compare_price REAL,
  category_id INTEGER,
  sizes TEXT DEFAULT '[]',
  colors TEXT DEFAULT '[]',
  materials TEXT DEFAULT '["PLA"]',
  images TEXT DEFAULT '[]',
  stock INTEGER DEFAULT 99,
  production_days INTEGER DEFAULT 3,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (category_id) REFERENCES categories(id)
)`);

// Seed products if database is brand new or products table is empty
const countStmt = db.prepare("SELECT COUNT(*) as cnt FROM products");
countStmt.step();
const { cnt } = countStmt.getAsObject();
countStmt.free();

if (cnt === 0) {
  console.log("Seeding products...");

  // Insert categories first
  const categories = ["Tendencia", "Soportes para Controles", "Decoración", "Personalizados"];
  const catIds = {};
  for (const cat of categories) {
    db.run("INSERT OR IGNORE INTO categories (name) VALUES (?)", [cat]);
    const s = db.prepare("SELECT id FROM categories WHERE name = ?");
    s.bind([cat]);
    s.step();
    catIds[cat] = s.getAsObject().id;
    s.free();
  }

  const seedProducts = [
    {
      name: "Flexi Animals",
      slug: "flexi-animals",
      description: "**Flexi Animals** es una colección de adorables animales articulados y flexibles, pensados para jugar, coleccionar y regalar.",
      price: 6000,
      compare_price: 10000,
      category: "Tendencia",
      images: ["/uploads/images/cover_image-1788283929064-462217625.jpg", "/uploads/images/images-1788283479368-430813442.jpg"],
      colors: ["#808080", "#c4a35a", "#1a1a2e", "#ff5f57"],
      sizes: ["10cm", "15cm", "20cm", "30cm"],
      materials: ["PLA"],
      production_days: 4,
    },
    {
      name: "Soporte para Mandos PS5 - XBOX",
      slug: "soporte-para-mandos-ps5-xbox",
      description: "**Soportes para Mandos PS5 y Xbox** diseñados para mantener tus controles organizados, seguros y siempre a la mano.",
      price: 30000,
      compare_price: 60000,
      category: "Soportes para Controles",
      images: ["/uploads/images/cover_image-1789499680778-774100578.jpg", "/uploads/images/images-1789499681569-472731152.jpg", "/uploads/images/images-1789499681691-499192089.jpg", "/uploads/images/images-1789499681779-919773570.jpg", "/uploads/images/images-1789499681825-949358512.jpg", "/uploads/images/images-1789499681898-288281121.jpg"],
      colors: ["#e53935", "#1565c0", "#000000"],
      sizes: ["Estándar"],
      materials: ["PLA"],
      production_days: 4,
    },
    {
      name: "Figuras estilo crochet",
      slug: "figuras-estilo-crochet",
      description: "Figuras con un acabado especial que imita el tejido de crochet, combinando la precisión de la impresión 3D con un look artesanal.",
      price: 55000,
      compare_price: 70000,
      category: "Tendencia",
      images: ["/uploads/images/cover_image-1789500289203-967354465.jpg", "/uploads/images/images-1789500289315-194773776.jpg", "/uploads/images/images-1789500289358-8930894.jpg", "/uploads/images/images-1789500289415-99380394.jpg", "/uploads/images/images-1789500289454-34106740.jpg", "/uploads/images/images-1789500289499-595147197.jpg"],
      colors: ["#fdd835", "#ffffff"],
      sizes: ["12cm", "15cm", "20cm"],
      materials: ["PLA"],
      production_days: 3,
    },
    {
      name: "Pato Verso",
      slug: "pato-verso",
      description: "Una serie de patos coleccionables únicos en su estilo, impresos en alta calidad para decorar cualquier espacio.",
      price: 70000,
      compare_price: 90000,
      category: "Tendencia",
      images: ["/uploads/images/images-1789501359680-519572941.jpg", "/uploads/images/images-1789501359543-643301763.jpg", "/uploads/images/images-1789501359745-211558234.jpg", "/uploads/images/images-1789501359772-793551024.jpg", "/uploads/images/images-1789501359810-548197441.jpg"],
      colors: ["#ff9800", "#000000", "#ffffff"],
      sizes: ["10cm", "15cm", "20cm"],
      materials: ["PLA", "Resina"],
      production_days: 4,
    },
    {
      name: "Clickers",
      slug: "clickers",
      description: "Figuras hiperrealistas inspiradas en los infectados Clickers, con texturas y formas que replican los detalles escalofriantes.",
      price: 35000,
      compare_price: 45000,
      category: "Tendencia",
      images: ["/uploads/images/cover_image-1789499887434-656579980.jpg", "/uploads/images/images-1789499887473-549896768.jpg", "/uploads/images/images-1789499887524-547486980.jpg", "/uploads/images/images-1789499887570-110345139.jpg"],
      colors: ["#e53935", "#7b1fa2", "#00bcd4", "#4caf50", "#ff9800", "#212121"],
      sizes: ["15cm", "25cm", "40cm"],
      materials: ["PLA"],
      production_days: 2,
    },
    {
      name: "Porta Vasos/Latas",
      slug: "porta-vasos-latas",
      description: "Portavasos con diseños únicos para mantener tus bebidas seguras y darle estilo a tu mesa.",
      price: 40000,
      compare_price: 55000,
      category: "Decoración",
      images: ["/uploads/images/cover_image-1789501887196-304273610.jpg", "/uploads/images/images-1789501887248-917784353.jpg", "/uploads/images/images-1789501887285-342221849.jpg", "/uploads/images/images-1789501887352-364896044.jpg", "/uploads/images/images-1789501887406-106717595.jpg"],
      colors: ["#795548", "#4caf50", "#8d6e63"],
      sizes: ["10cm", "15cm"],
      materials: ["PLA"],
      production_days: 3,
    },
    {
      name: "Tu Diseño Personalizado",
      slug: "tu-diseno-personalizado",
      description: "Envíanos tu idea o archivo 3D y lo hacemos realidad. Cotización según complejidad y tamaño.",
      price: 50000,
      compare_price: null,
      category: "Personalizados",
      images: ["/uploads/images/custom.jpg"],
      colors: ["#9c27b0", "#00bcd4", "#ff5722", "#4caf50"],
      sizes: ["Según diseño"],
      materials: ["PLA", "PETG", "Resina", "TPU"],
      production_days: 7,
    },
  ];

  for (const p of seedProducts) {
    db.run(
      `INSERT INTO products (name, slug, description, price, compare_price, category_id, sizes, colors, materials, images, stock, production_days)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        p.name,
        p.slug,
        p.description,
        p.price,
        p.compare_price,
        catIds[p.category] || null,
        JSON.stringify(p.sizes),
        JSON.stringify(p.colors),
        JSON.stringify(p.materials),
        JSON.stringify(p.images),
        99,
        p.production_days,
      ]
    );
  }
  console.log(`Seeded ${seedProducts.length} products.`);
}

const data = db.export();
fs.writeFileSync(dbPath, Buffer.from(data));

// MIGRATION: Migrate old categories to new scalable categories
const newCategories = [
  "Setup Gamer & Accesorios",
  "Coleccionables & Figuras",
  "Deco Hogar & Jardín",
  "Soportes y Organización",
  "Personalizados"
];

const newCatIds = {};
for (const cat of newCategories) {
  db.run("INSERT OR IGNORE INTO categories (name) VALUES (?)", [cat]);
  const s = db.prepare("SELECT id FROM categories WHERE name = ?");
  s.bind([cat]);
  s.step();
  newCatIds[cat] = s.getAsObject().id;
  s.free();
}

const mappings = {
  "Figuras Gaming": "Coleccionables & Figuras",
  "Anime": "Coleccionables & Figuras",
  "Soportes para Controles": "Soportes y Organización",
  "Decoración": "Deco Hogar & Jardín",
  "Tendencia": "Coleccionables & Figuras",
  "Setup Gamer": "Setup Gamer & Accesorios",
  "Coleccionables": "Coleccionables & Figuras",
  "Deco Hogar": "Deco Hogar & Jardín",
  "Personalizados": "Personalizados"
};

const res = db.exec("SELECT id, name FROM categories");
if (res.length > 0) {
  const oldCats = res[0].values;
  for (const [id, name] of oldCats) {
    const mappedName = mappings[name];
    if (mappedName && newCatIds[mappedName] && newCatIds[mappedName] !== id) {
      db.run("UPDATE products SET category_id = ? WHERE category_id = ?", [newCatIds[mappedName], id]);
    }
  }
}

const usedIds = Object.values(newCatIds).join(',');
db.run(`DELETE FROM categories WHERE id NOT IN (${usedIds})`);

try {
  db.run(`ALTER TABLE products ADD COLUMN variants TEXT DEFAULT '[]'`);
  console.log("Added variants column to products");
} catch (e) {
  // column already exists
}

// Ensure NanoBanana catalog products exist if DB is empty (idempotent by unique slug)
const finalCountStmt = db.prepare("SELECT COUNT(*) as cnt FROM products");
finalCountStmt.step();
const { cnt: currentProductCount } = finalCountStmt.getAsObject();
finalCountStmt.free();

const extraCatalogProducts = [
  {
    name: "Clickers",
    slug: "clickers",
    description: "Colección de figuras y gadgets antiestrés Clickers impresos en 3D con texturas detalladas y sensación mecánica.",
    price: 35000,
    compare_price: 45000,
    category: "Coleccionables & Figuras",
    images: ["/catalog/clickers/clickers-1.jpg", "/catalog/clickers/clickers-2.jpg", "/catalog/clickers/clickers-3.jpg", "/catalog/clickers/clickers-4.jpg"],
    colors: ["#e53935", "#7b1fa2", "#00bcd4", "#4caf50", "#ff9800", "#212121"],
    sizes: ["15cm", "25cm", "40cm"],
    materials: ["PLA"],
    production_days: 2,
    variants: [
      { image: "/catalog/clickers/clickers-1.jpg", name: "Clicker Edición Clásica", description: "Diseño principal con acabado texturizado en alta definición y sensación mecánica ideal para escritorio o colección.", price: 35000 },
      { image: "/catalog/clickers/clickers-2.jpg", name: "Clicker Detalle Cordyceps", description: "Versión con relieve orgánico profundo e inspiración survival horror, pintada o en filamento multicolor.", price: 42000 },
      { image: "/catalog/clickers/clickers-3.jpg", name: "Clicker Edición Coleccionista", description: "Pieza de exhibición con contrastes de luz y textura hiperrealista en PLA de alta densidad.", price: 45000 },
      { image: "/catalog/clickers/clickers-4.jpg", name: "Clicker Pocket / Llavero", description: "Formato compacto pensado para llevar contigo y usar como gadget antiestrés diario.", price: 25000 },
    ],
  },
  {
    name: "Figuras estilo crochet",
    slug: "figuras-estilo-crochet",
    description: "Adorables figuras impresas en 3D con un acabado texturizado único que imita el tejido a crochet (amigurumi).",
    price: 55000,
    compare_price: 70000,
    category: "Coleccionables & Figuras",
    images: ["/catalog/crochet/crochet-1.jpg", "/catalog/crochet/crochet-2.jpg", "/catalog/crochet/crochet-3.jpg", "/catalog/crochet/crochet-4.jpg", "/catalog/crochet/crochet-5.jpg", "/catalog/crochet/crochet-6.jpg", "/catalog/crochet/crochet-7.jpg"],
    colors: ["#fdd835", "#ffffff", "#f472b6", "#60a5fa"],
    sizes: ["12cm", "15cm", "20cm"],
    materials: ["PLA"],
    production_days: 3,
    variants: [
      { image: "/catalog/crochet/crochet-1.jpg", name: "Amigurumi 3D — Modelo Clásico", description: "Figura texturizada estilo crochet con la durabilidad del PLA y apariencia artesanal.", price: 55000 },
      { image: "/catalog/crochet/crochet-2.jpg", name: "Amigurumi 3D — Edición Pastel", description: "Acabado suave tipo lana tejida a mano, ideal para regalo o decoración de escritorio.", price: 55000 },
      { image: "/catalog/crochet/crochet-3.jpg", name: "Amigurumi 3D — Edición Gamer", description: "Personaje con textura de punto crochet en alta resolución sin costuras.", price: 58000 },
      { image: "/catalog/crochet/crochet-4.jpg", name: "Amigurumi 3D — Serie Mini", description: "Versión compacta coleccionable con relieve tejido en cada capa.", price: 45000 },
      { image: "/catalog/crochet/crochet-5.jpg", name: "Amigurumi 3D — Duo Pack", description: "Diseño especial con detalles en contraste de color y textura realista.", price: 60000 },
      { image: "/catalog/crochet/crochet-6.jpg", name: "Amigurumi 3D — Edición Especial", description: "Pieza decorativa resistente al polvo y al paso del tiempo.", price: 55000 },
      { image: "/catalog/crochet/crochet-7.jpg", name: "Amigurumi 3D — Edición Deluxe", description: "Acabado premium de estudio con textura crochet hiperdetallada.", price: 62000 },
    ],
  },
  {
    name: "Llaveros personalizados",
    slug: "llaveros-personalizados",
    description: "Llaveros resistentes y con diseños únicos impresos en 3D. Ideales para regalos, souvenirs o personalizar tus llaves y mochilas.",
    price: 12000,
    compare_price: 18000,
    category: "Personalizados",
    images: ["/catalog/llaveros/llaveros-1.webp", "/catalog/llaveros/llaveros-2.webp", "/catalog/llaveros/llaveros-3.webp", "/catalog/llaveros/llaveros-4.webp", "/catalog/llaveros/llaveros-5.webp"],
    colors: ["#1a1a1a", "#ffffff", "#e62e2d", "#2563eb", "#c4a35a"],
    sizes: ["Estándar (5-7cm)"],
    materials: ["PLA", "PETG"],
    production_days: 2,
    variants: [
      { image: "/catalog/llaveros/llaveros-1.webp", name: "Llavero Personalizado — Diseño 1", description: "Llavero multicolor impreso en 3D con argolla metálica reforzada.", price: 12000 },
      { image: "/catalog/llaveros/llaveros-2.webp", name: "Llavero Personalizado — Diseño 2", description: "Acabado de alto contraste con relieve limpio y resistente al uso diario.", price: 12000 },
      { image: "/catalog/llaveros/llaveros-3.webp", name: "Llavero Personalizado — Diseño 3", description: "Personalizable con nombre, logo o personaje favorito en hasta 4 colores.", price: 14000 },
      { image: "/catalog/llaveros/llaveros-4.webp", name: "Llavero Personalizado — Diseño 4", description: "Ligero, lavable y con colores sólidos que no se despintan.", price: 12000 },
      { image: "/catalog/llaveros/llaveros-5.webp", name: "Llavero Personalizado — Diseño 5", description: "Ideal para recuerdos de eventos, marcas o regalos corporativos (descuento por volumen).", price: 15000 },
    ],
  },
  {
    name: "Pato Verso",
    slug: "pato-verso",
    description: "Divertida colección de patos disfrazados de tus personajes favoritos, impresos en 3D con gran nivel de detalle.",
    price: 35000,
    compare_price: 45000,
    category: "Coleccionables & Figuras",
    images: ["/catalog/patoverso/patoverso-1.jpg", "/catalog/patoverso/patoverso-2.jpg", "/catalog/patoverso/patoverso-3.jpg", "/catalog/patoverso/patoverso-4.jpg", "/catalog/patoverso/patoverso-5.jpg"],
    colors: ["#ff9800", "#000000", "#ffffff", "#e53935"],
    sizes: ["10cm", "15cm", "20cm"],
    materials: ["PLA"],
    production_days: 3,
    variants: [
      { image: "/catalog/patoverso/patoverso-1.jpg", name: "PatoVerso — Personaje 1", description: "Patito coleccionable edición cosplay impreso en múltiples colores.", price: 35000 },
      { image: "/catalog/patoverso/patoverso-2.jpg", name: "PatoVerso — Personaje 2", description: "Figura decorativa perfecta para darle personalidad a tu escritorio o setup.", price: 35000 },
      { image: "/catalog/patoverso/patoverso-3.jpg", name: "PatoVerso — Personaje 3", description: "Acabado multicolor sin pintura superficial: el color es el propio filamento.", price: 38000 },
      { image: "/catalog/patoverso/patoverso-4.jpg", name: "PatoVerso — Personaje 4", description: "Diseño exclusivo de la serie PatoVerso en alta resolución.", price: 38000 },
      { image: "/catalog/patoverso/patoverso-5.jpg", name: "PatoVerso — Edición Neón", description: "Edición especial de colección con contraste vibrante para vitrina o escritorio.", price: 42000 },
    ],
  },
  {
    name: "Porta Vasos/Latas",
    slug: "porta-vasos-latas",
    description: "Prácticos y llamativos porta latas o porta vasos impresos en 3D. Diseños creativos que mantienen tus bebidas estables y con estilo.",
    price: 40000,
    compare_price: 55000,
    category: "Deco Hogar & Jardín",
    images: ["/catalog/portalatas/portalatas-1.jpg", "/catalog/portalatas/portalatas-2.jpg", "/catalog/portalatas/portalatas-3.jpg", "/catalog/portalatas/portalatas-4.jpg", "/catalog/portalatas/portalatas-5.jpg", "/catalog/portalatas/portalatas-6.jpg"],
    colors: ["#795548", "#4caf50", "#1a1a1a", "#e53935"],
    sizes: ["Lata 330ml", "Lata 355ml", "Vaso estándar"],
    materials: ["PLA", "PETG"],
    production_days: 3,
    variants: [
      { image: "/catalog/portalatas/portalatas-1.jpg", name: "Porta Latas — Edición Clásica", description: "Soporte térmico con agarre ergonómico para latas y bebidas frías.", price: 40000 },
      { image: "/catalog/portalatas/portalatas-2.jpg", name: "Porta Lata Calavera", description: "Porta latas con diseño de calavera impreso en 3D, ideal para darle personalidad a tus reuniones.", price: 45000 },
      { image: "/catalog/portalatas/portalatas-3.jpg", name: "Porta Latas — Diseño Barril", description: "Inspirado en barril rústico, resistente y lavable.", price: 42000 },
      { image: "/catalog/portalatas/portalatas-4.jpg", name: "Porta Vasos — Edición Gamer", description: "Base antideslizante pensada para proteger tu escritorio de condensación.", price: 38000 },
      { image: "/catalog/portalatas/portalatas-5.jpg", name: "Porta Latas — Edición Oscura", description: "Acabado mate texturizado con aislamiento para mantener tu bebida fría.", price: 42000 },
      { image: "/catalog/portalatas/portalatas-6.jpg", name: "Porta Latas — Colección Especial", description: "Pieza robusta de pared gruesa para latas estándar y botellas.", price: 45000 },
    ],
  },
  {
    name: "Soporte para Auriculares",
    slug: "soporte-auriculares-calavera",
    description: "Soporte de escritorio para diademas y auriculares. Diseños imponentes que organizan tu setup gamer y decoran tu espacio.",
    price: 55000,
    compare_price: 75000,
    category: "Setup Gamer & Accesorios",
    images: ["/catalog/soporte-auriculares/soporte-auriculares-1.jpg", "/catalog/soporte-auriculares/soporte-auriculares-2.jpg", "/catalog/soporte-auriculares/soporte-auriculares-3.jpg"],
    colors: ["#1a1a1a", "#ffffff", "#e53935", "#00bcd4"],
    sizes: ["Estándar"],
    materials: ["PLA", "PETG"],
    production_days: 3,
    variants: [
      { image: "/catalog/soporte-auriculares/soporte-auriculares-1.jpg", name: "Soporte Auriculares — Edición Studio", description: "Base estable de centro de gravedad bajo para diademas gamer o de estudio.", price: 55000 },
      { image: "/catalog/soporte-auriculares/soporte-auriculares-2.jpg", name: "Soporte Auriculares — Diseño Temático", description: "Escultura funcional impresa en 3D con apoyo curvo que no marca la diadema.", price: 60000 },
      { image: "/catalog/soporte-auriculares/soporte-auriculares-3.jpg", name: "Soporte Auriculares — Edición Pro", description: "Acabado mate de alta resistencia para setups minimalistas o RGB.", price: 62000 },
    ],
  },
  {
    name: "Soporte para Vinos",
    slug: "soporte-para-vinos",
    description: "Elegante y original soporte para botellas de vino impreso en 3D. Diseños creativos que sostienen la botella en equilibrio.",
    price: 65000,
    compare_price: 85000,
    category: "Deco Hogar & Jardín",
    images: ["/catalog/soporte-vinos/soporte-vinos-1.jpg", "/catalog/soporte-vinos/soporte-vinos-2.jpg", "/catalog/soporte-vinos/soporte-vinos-3.jpg", "/catalog/soporte-vinos/soporte-vinos-4.jpg"],
    colors: ["#ffffff", "#1a1a1a", "#c4a35a"],
    sizes: ["Estándar (750ml)"],
    materials: ["PLA", "PETG"],
    production_days: 4,
    variants: [
      { image: "/catalog/soporte-vinos/soporte-vinos-1.jpg", name: "Soporte de Vinos — Ganso Equilibrista", description: "El centro de atención de cualquier cena: sostiene la botella en equilibrio con diseño escultural.", price: 65000 },
      { image: "/catalog/soporte-vinos/soporte-vinos-2.jpg", name: "Soporte de Vinos — Geometría Moderna", description: "Botellero minimalista con equilibrio por gravedad para botellas estándar de 750 ml.", price: 65000 },
      { image: "/catalog/soporte-vinos/soporte-vinos-3.jpg", name: "Soporte de Vinos — Edición Escultural", description: "Pieza decorativa de alta densidad pensada para comedor, cava o regalo.", price: 70000 },
      { image: "/catalog/soporte-vinos/soporte-vinos-4.jpg", name: "Soporte de Vinos — Edición Colección", description: "Acabado limpio en PLA reforzado capaz de soportar botellas llenas con total estabilidad.", price: 72000 },
    ],
  },
  {
    name: "Soporte para Mandos PS5 - XBOX",
    slug: "soporte-para-mandos-ps5-xbox",
    description: "Soportes diseñados para controles de PlayStation y Xbox. Mantienen tus mandos organizados, seguros y exhibidos en tu setup.",
    price: 35000,
    compare_price: 55000,
    category: "Soportes y Organización",
    images: ["/catalog/soportes-mandos/soportes-mandos-1.jpg", "/catalog/soportes-mandos/soportes-mandos-2.jpg", "/catalog/soportes-mandos/soportes-mandos-3.jpg", "/catalog/soportes-mandos/soportes-mandos-4.jpg", "/catalog/soportes-mandos/soportes-mandos-5.jpg", "/catalog/soportes-mandos/soportes-mandos-6.jpg", "/catalog/soportes-mandos/soportes-mandos-7.jpg"],
    colors: ["#e53935", "#1565c0", "#000000", "#ffffff"],
    sizes: ["Estándar"],
    materials: ["PLA"],
    production_days: 3,
    variants: [
      { image: "/catalog/soportes-mandos/soportes-mandos-1.jpg", name: "Soporte de Mando — Edición Clásica", description: "Base ergonómica compatible con DualSense PS5 y controles Xbox Series.", price: 35000 },
      { image: "/catalog/soportes-mandos/soportes-mandos-2.jpg", name: "Soporte de Mando — Edición Gamer", description: "Exhibe tu control favorito evitando rayones y caídas del escritorio.", price: 35000 },
      { image: "/catalog/soportes-mandos/soportes-mandos-3.jpg", name: "Soporte de Mando — Temático", description: "Diseño escultural impreso en 3D con apoyo firme para el control.", price: 40000 },
      { image: "/catalog/soportes-mandos/soportes-mandos-4.jpg", name: "Soporte de Mando — Doble / Setup", description: "Ideal para mantener tu estación de juego ordenada y con estilo.", price: 42000 },
      { image: "/catalog/soportes-mandos/soportes-mandos-5.jpg", name: "Soporte de Mando — Minimalista", description: "Perfil compacto con inclinación perfecta para acceso rápido.", price: 32000 },
      { image: "/catalog/soportes-mandos/soportes-mandos-6.jpg", name: "Soporte de Mando — Edición Colección", description: "Acabado mate de alta precisión personalizable en el color de tu setup.", price: 38000 },
      { image: "/catalog/soportes-mandos/soportes-mandos-7.jpg", name: "Soporte de Mando — Edición Especial", description: "Pieza robusta para controles PS5, Xbox y Nintendo Pro Controller.", price: 40000 },
    ],
  },
];

if (currentProductCount === 0) {
  for (const p of extraCatalogProducts) {
    db.run(
      `INSERT OR IGNORE INTO products (name, slug, description, price, compare_price, category_id, sizes, colors, materials, images, variants, stock, production_days)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        p.name,
        p.slug,
        p.description,
        p.price,
        p.compare_price,
        newCatIds[p.category] || null,
        JSON.stringify(p.sizes),
        JSON.stringify(p.colors),
        JSON.stringify(p.materials),
        JSON.stringify(p.images),
        JSON.stringify(p.variants),
        99,
        p.production_days,
      ]
    );
  }
}

const migratedData = db.export();
fs.writeFileSync(dbPath, Buffer.from(migratedData));

console.log("Database initialized/migrated and saved to", dbPath);
