// prisma/seed.js — Seed Ghana telco networks and default data bundles
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const networks = [
  {
    code: "mtn",
    name: "MTN Ghana",
    tagline: "Everywhere you go",
    primaryColor: "#FFCC00",
    prefixes: "024,025,053,054,055,059",
    displayOrder: 1,
  },
  {
    code: "telecel",
    name: "Telecel Ghana",
    tagline: "Connecting the future",
    primaryColor: "#E60000",
    prefixes: "020,050",
    displayOrder: 2,
  },
  {
    code: "at",
    name: "AT (AirtelTigo)",
    tagline: "Life is simple",
    primaryColor: "#005696",
    prefixes: "026,027,056,057",
    displayOrder: 3,
  },
];

const bundles = {
  mtn: [
    { code: "MTN-1GB-NOEXP", name: "1.0 GB Non-Expiry", dataAmountMb: 1024, validity: "Non-Expiry", priceGhs: 10.0, costGhs: 8.5, isPopular: false },
    { code: "MTN-2.5GB-NOEXP", name: "2.5 GB Non-Expiry", dataAmountMb: 2560, validity: "Non-Expiry", priceGhs: 22.0, costGhs: 19.0, isPopular: true },
    { code: "MTN-5GB-NOEXP", name: "5.0 GB Non-Expiry", dataAmountMb: 5120, validity: "Non-Expiry", priceGhs: 40.0, costGhs: 35.0, isPopular: true },
    { code: "MTN-10GB-NOEXP", name: "10.0 GB Non-Expiry", dataAmountMb: 10240, validity: "Non-Expiry", priceGhs: 75.0, costGhs: 65.0, isPopular: true },
    { code: "MTN-20GB-NOEXP", name: "20.0 GB Non-Expiry", dataAmountMb: 20480, validity: "Non-Expiry", priceGhs: 140.0, costGhs: 125.0, isPopular: false },
    { code: "MTN-50GB-NOEXP", name: "50.0 GB Non-Expiry", dataAmountMb: 51200, validity: "Non-Expiry", priceGhs: 320.0, costGhs: 290.0, isPopular: false },
    { code: "MTN-100GB-NOEXP", name: "100.0 GB Non-Expiry", dataAmountMb: 102400, validity: "Non-Expiry", priceGhs: 580.0, costGhs: 530.0, isPopular: false },
  ],
  telecel: [
    { code: "TC-1GB-30D", name: "1.0 GB (30 Days)", dataAmountMb: 1024, validity: "30 Days", priceGhs: 9.0, costGhs: 7.8, isPopular: false },
    { code: "TC-2.5GB-30D", name: "2.5 GB (30 Days)", dataAmountMb: 2560, validity: "30 Days", priceGhs: 20.0, costGhs: 17.5, isPopular: true },
    { code: "TC-5GB-30D", name: "5.0 GB (30 Days)", dataAmountMb: 5120, validity: "30 Days", priceGhs: 38.0, costGhs: 33.0, isPopular: true },
    { code: "TC-10GB-30D", name: "10.0 GB (30 Days)", dataAmountMb: 10240, validity: "30 Days", priceGhs: 70.0, costGhs: 61.0, isPopular: true },
    { code: "TC-20GB-30D", name: "20.0 GB (30 Days)", dataAmountMb: 20480, validity: "30 Days", priceGhs: 130.0, costGhs: 115.0, isPopular: false },
    { code: "TC-50GB-30D", name: "50.0 GB (30 Days)", dataAmountMb: 51200, validity: "30 Days", priceGhs: 300.0, costGhs: 270.0, isPopular: false },
  ],
  at: [
    { code: "AT-1.5GB-NOEXP", name: "1.5 GB Big Time", dataAmountMb: 1536, validity: "Non-Expiry", priceGhs: 10.0, costGhs: 8.0, isPopular: false },
    { code: "AT-3GB-NOEXP", name: "3.0 GB Big Time", dataAmountMb: 3072, validity: "Non-Expiry", priceGhs: 20.0, costGhs: 17.0, isPopular: true },
    { code: "AT-6GB-NOEXP", name: "6.0 GB Big Time", dataAmountMb: 6144, validity: "Non-Expiry", priceGhs: 36.0, costGhs: 31.0, isPopular: true },
    { code: "AT-12GB-NOEXP", name: "12.0 GB Big Time", dataAmountMb: 12288, validity: "Non-Expiry", priceGhs: 68.0, costGhs: 59.0, isPopular: true },
    { code: "AT-25GB-NOEXP", name: "25.0 GB Big Time", dataAmountMb: 25600, validity: "Non-Expiry", priceGhs: 125.0, costGhs: 110.0, isPopular: false },
    { code: "AT-60GB-NOEXP", name: "60.0 GB Big Time", dataAmountMb: 61440, validity: "Non-Expiry", priceGhs: 280.0, costGhs: 250.0, isPopular: false },
  ],
};

async function main() {
  for (const net of networks) {
    const created = await prisma.network.upsert({
      where: { code: net.code },
      update: { name: net.name, tagline: net.tagline, primaryColor: net.primaryColor, prefixes: net.prefixes, displayOrder: net.displayOrder },
      create: net,
    });
    console.log(`Network ${created.name} (id=${created.id})`);

    for (const b of bundles[net.code] || []) {
      await prisma.bundle.upsert({
        where: { networkId_code: { networkId: created.id, code: b.code } },
        update: { priceGhs: b.priceGhs, costGhs: b.costGhs, name: b.name },
        create: { ...b, networkId: created.id },
      });
    }
    console.log(`  Seeded ${(bundles[net.code] || []).length} bundles`);
  }
  console.log("Seed complete.");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
