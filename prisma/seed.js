const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

require('dotenv').config({ path: '.env.local' });
require('dotenv').config({ path: '.env' });

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
const pool = new Pool({
  connectionString,
  ssl: process.env.NODE_ENV === 'production' || (connectionString && connectionString.includes('supabase'))
    ? { rejectUnauthorized: false }
    : undefined,
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

// Inline package data (mirrors src/lib/packages-data.ts — keep in sync)
const PACKAGES = [
  { slug: "sweet-start",           name: "Sweet Start",           serviceType: "TRUCK",  servings: 30,  price: 270, extraGuestPrice: 5, durationMins: 45, badge: "Great Value",      imageUrl: "/images/packages_truck/sweet_star.jpg",             features: JSON.stringify(["Up to 30 Premium Servings included","45 Minute Service","Premium Ice Cream Selection","Extra guests at $5 each"]), sortOrder: 1  },
  { slug: "classic-celebration",   name: "Classic Celebration",   serviceType: "TRUCK",  servings: 50,  price: 360, extraGuestPrice: 5, durationMins: 45, badge: null,               imageUrl: "/images/packages_truck/classic_celebiation.jpg",    features: JSON.stringify(["Up to 50 Premium Servings included","45 Minute Service","Premium Ice Cream Selection","Extra guests at $5 each"]), sortOrder: 2  },
  { slug: "signature-celebration", name: "Signature Celebration", serviceType: "TRUCK",  servings: 75,  price: 445, extraGuestPrice: 5, durationMins: 45, badge: "Most Popular",     imageUrl: "/images/packages_truck/signature_celebration.jpg",  features: JSON.stringify(["Up to 75 Premium Servings included","45 Minute Service","Premium Ice Cream Selection","Extra guests at $5 each"]), sortOrder: 3  },
  { slug: "grand-celebration",     name: "Grand Celebration",     serviceType: "TRUCK",  servings: 100, price: 515, extraGuestPrice: 5, durationMins: 45, badge: null,               imageUrl: "/images/packages_truck/grand_celebiation.jpg",      features: JSON.stringify(["Up to 100 Premium Servings included","45 Minute Service","Premium Ice Cream Selection","Extra guests at $5 each"]), sortOrder: 4  },
  { slug: "elite-celebration",     name: "Elite Celebration",     serviceType: "TRUCK",  servings: 150, price: 745, extraGuestPrice: 5, durationMins: 60, badge: "Corporate Choice", imageUrl: "/images/packages_truck/elite_celebration.jpg",      features: JSON.stringify(["Up to 150 Premium Servings included","1 Hour Service","Premium Ice Cream Selection","Extra guests at $5 each"]), sortOrder: 5  },
  { slug: "platinum-celebration",  name: "Platinum Celebration",  serviceType: "TRUCK",  servings: 200, price: 970, extraGuestPrice: 5, durationMins: 90, badge: null,               imageUrl: "/images/packages_truck/platinum_celebiation.jpg",   features: JSON.stringify(["Up to 200 Premium Servings included","1h 30m Service","Premium Ice Cream Selection","Extra guests at $5 each"]), sortOrder: 6  },
  { slug: "quick-scoop",           name: "Quick Scoop",           serviceType: "VAN",    servings: 30,  price: 210, extraGuestPrice: 5, durationMins: 40, badge: null,               imageUrl: "/images/van_packages/quick_scoop.jpg",              features: JSON.stringify(["Up to 30 Premium Servings included","40 Minute Service","Premium Ice Cream Selection","Extra guests at $5 each"]), sortOrder: 7  },
  { slug: "party-favorite",        name: "Party Favorite",        serviceType: "VAN",    servings: 50,  price: 295, extraGuestPrice: 5, durationMins: 40, badge: "Best Value",       imageUrl: "/images/van_packages/party_favorite.jpg",           features: JSON.stringify(["Up to 50 Premium Servings included","40 Minute Service","Premium Ice Cream Selection","Extra guests at $5 each"]), sortOrder: 8  },
  { slug: "community-choice",      name: "Community Choice",      serviceType: "VAN",    servings: 75,  price: 385, extraGuestPrice: 5, durationMins: 40, badge: null,               imageUrl: "/images/van_packages/community_choice.jpg",         features: JSON.stringify(["Up to 75 Premium Servings included","40 Minute Service","Premium Ice Cream Selection","Extra guests at $5 each"]), sortOrder: 9  },
  { slug: "festival-favorite",     name: "Festival Favorite",     serviceType: "VAN",    servings: 100, price: 470, extraGuestPrice: 5, durationMins: 40, badge: "Highly Rated",     imageUrl: "/images/van_packages/festival.jpg",                 features: JSON.stringify(["Up to 100 Premium Servings included","40 Minute Service","Premium Ice Cream Selection","Extra guests at $5 each"]), sortOrder: 10 },
  { slug: "big-smile-package",     name: "Big Smile Package",     serviceType: "VAN",    servings: 150, price: 715, extraGuestPrice: 4, durationMins: 60, badge: null,               imageUrl: "/images/van_packages/big_smile.jpg",                features: JSON.stringify(["Up to 150 Premium Servings included","1 Hour Service","Premium Ice Cream Selection","Extra guests at $4 each"]), sortOrder: 11 },
  { slug: "signature-experience",  name: "Signature Experience",  serviceType: "VAN",    servings: 200, price: 845, extraGuestPrice: 4, durationMins: 60, badge: "Maximum Luxury",   imageUrl: "/images/van_packages/signature_experience.jpg",     features: JSON.stringify(["Up to 200 Premium Servings included","1 Hour Service","Premium Ice Cream Selection","Extra guests at $4 each"]), sortOrder: 12 },
  { slug: "custom-events",         name: "Custom Events",         serviceType: "CUSTOM", servings: 300, price: 0,   extraGuestPrice: 0, durationMins: 0,  badge: "200+ Guests",      imageUrl: "/images/van_packages/custom_event.jpg",             features: JSON.stringify(["Custom number of servings","Custom duration & logistics","Multiple vehicles available","Fully customized menu","Dedicated event coordinator"]), sortOrder: 13 },
];

const DEFAULT_SETTINGS = {
  companyName: "WE Ice Cream Truck",
  businessHours: "Available 24 hours by reservation, 7 days a week",
  companyPhone: "781-824-7000",
  companyEmail: "info@weicecreamtruck.com",
  companyAddress: "38 Woodland Rd, Georgetown, MA 01833",
  COMPANY_ZIP_CODE: "02108",
  serviceRadius: "0",
  travelFeePerMile: "2.00",
  taxRate: "0",
  bookingAutoApprove: "true",
  logoUrl: "/images/we-icecream.jpg",
  faviconUrl: "/favicon.ico",
  seoTitle: "WE Ice Cream Truck - Premium Ice Cream Catering in Massachusetts",
  seoDescription: "Massachusetts' most trusted premium ice cream truck catering service. Available for birthdays, corporate events, weddings, and celebrations across Massachusetts starting at $210.",
  facebookUrl: "",
  instagramUrl: "",
  aiAssistantName: "WE Ice Cream Truck AI Concierge",
  aiAssistantSystemPrompt:
    "You are the WE Ice Cream Truck AI Concierge — helpful, warm, and professional. Help customers compare Truck and Sprinter Van packages (starting at $210 for Quick Scoop and $270 for Sweet Start), explain that travel is $2.00 per actual driving mile from our Boston dispatch (ZIP 02108) with 0 free miles, and guide them to /book. Contact: 781-824-7000 | info@weicecreamtruck.com.",
};

async function main() {
  console.log('Seeding production database (CLI-only, idempotent)...');

  // 1. Seed Owner User from environment (never hardcode passwords in source control)
  const ownerEmail = (process.env.ADMIN_SEED_EMAIL || 'info@weicecreamtruck.com').toLowerCase();
  const ownerPassword = process.env.ADMIN_SEED_PASSWORD;
  const existingOwner = await prisma.user.findUnique({ where: { email: ownerEmail } });

  if (!existingOwner && !ownerPassword) {
    throw new Error('ADMIN_SEED_PASSWORD env var is required to create the initial OWNER account.');
  }

  if (ownerPassword) {
    const hashedOwnerPassword = await bcrypt.hash(ownerPassword, 12);
    await prisma.user.upsert({
      where: { email: ownerEmail },
      update: {
        passwordHash: hashedOwnerPassword,
        role: 'OWNER',
        name: 'Khaldoun Alhiari',
        permissions: '["*"]',
        active: true,
        deletedAt: null,
      },
      create: {
        email: ownerEmail,
        passwordHash: hashedOwnerPassword,
        role: 'OWNER',
        name: 'Khaldoun Alhiari',
        permissions: '["*"]',
        active: true,
      },
    });
    console.log(`Owner account synced: ${ownerEmail}`);
  } else {
    console.log(`Owner account already exists (${ownerEmail}); password unchanged.`);
  }

  // 2. Seed Packages
  for (const pkg of PACKAGES) {
    await prisma.package.upsert({
      where: { slug: pkg.slug },
      update: {
        name: pkg.name,
        serviceType: pkg.serviceType,
        servings: pkg.servings,
        price: pkg.price,
        extraGuestPrice: pkg.extraGuestPrice,
        durationMins: pkg.durationMins,
        badge: pkg.badge,
        imageUrl: pkg.imageUrl,
        features: pkg.features,
        isActive: true,
        deletedAt: null,
        sortOrder: pkg.sortOrder,
        extraPiecePrice: 0,
      },
      create: {
        slug: pkg.slug,
        name: pkg.name,
        serviceType: pkg.serviceType,
        servings: pkg.servings,
        price: pkg.price,
        extraGuestPrice: pkg.extraGuestPrice,
        durationMins: pkg.durationMins,
        badge: pkg.badge,
        imageUrl: pkg.imageUrl,
        features: pkg.features,
        isActive: true,
        sortOrder: pkg.sortOrder,
        extraPiecePrice: 0,
      },
    });
  }
  console.log(`${PACKAGES.length} packages synced.`);

  // 3. Seed default Vehicles
  const vehicles = [
    { code: 'TRUCK-01', name: 'Classic Truck #1', type: 'TRUCK', status: 'AVAILABLE' },
    { code: 'TRUCK-02', name: 'Classic Truck #2', type: 'TRUCK', status: 'AVAILABLE' },
    { code: 'VAN-01',   name: 'Sprinter Van #1',  type: 'VAN',   status: 'AVAILABLE' },
  ];
  for (const v of vehicles) {
    await prisma.vehicle.upsert({
      where: { code: v.code },
      update: { ...v, deletedAt: null },
      create: v,
    });
  }
  console.log(`${vehicles.length} vehicles synced.`);

  // 4. Seed clean Settings (create-if-missing to avoid overwriting live changes)
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    const existing = await prisma.setting.findUnique({ where: { key } });
    if (!existing) {
      await prisma.setting.create({ data: { key, value } });
    }
  }
  console.log('Default business settings verified.');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
