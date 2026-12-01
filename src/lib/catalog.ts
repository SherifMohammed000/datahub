export interface NetworkRecord {
  code: string;
  name: string;
  tagline: string;
  primaryColor: string;
  prefixes: string[];
  displayOrder: number;
  isActive: boolean;
}

export interface BundleRecord {
  id: string;
  networkCode: string;
  networkName: string;
  code: string;
  name: string;
  dataAmountMb: number;
  validity: string;
  priceGhs: number;
  costGhs: number;
  isPopular: boolean;
  isActive: boolean;
  displayOrder: number;
}

export const DEFAULT_NETWORKS: NetworkRecord[] = [
  {
    code: "mtn",
    name: "MTN Ghana",
    tagline: "Everywhere you go",
    primaryColor: "#FFCC00",
    prefixes: ["024", "025", "053", "054", "055", "059"],
    displayOrder: 1,
    isActive: true,
  },
  {
    code: "telecel",
    name: "Telecel Ghana",
    tagline: "Connecting the future",
    primaryColor: "#E60000",
    prefixes: ["020", "050"],
    displayOrder: 2,
    isActive: true,
  },
  {
    code: "at",
    name: "AT (AirtelTigo)",
    tagline: "Life is simple",
    primaryColor: "#005696",
    prefixes: ["026", "027", "056", "057"],
    displayOrder: 3,
    isActive: true,
  },
];

export const DEFAULT_BUNDLES: BundleRecord[] = [
  // MTN Ghana
  { id: "MTN-1GB-NOEXP", networkCode: "mtn", networkName: "MTN Ghana", code: "MTN-1GB-NOEXP", name: "1.0 GB Non-Expiry", dataAmountMb: 1024, validity: "Non-Expiry", priceGhs: 10, costGhs: 8.5, isPopular: false, isActive: true, displayOrder: 1 },
  { id: "MTN-2.5GB-NOEXP", networkCode: "mtn", networkName: "MTN Ghana", code: "MTN-2.5GB-NOEXP", name: "2.5 GB Non-Expiry", dataAmountMb: 2560, validity: "Non-Expiry", priceGhs: 22, costGhs: 19, isPopular: true, isActive: true, displayOrder: 2 },
  { id: "MTN-5GB-NOEXP", networkCode: "mtn", networkName: "MTN Ghana", code: "MTN-5GB-NOEXP", name: "5.0 GB Non-Expiry", dataAmountMb: 5120, validity: "Non-Expiry", priceGhs: 40, costGhs: 35, isPopular: true, isActive: true, displayOrder: 3 },
  { id: "MTN-10GB-NOEXP", networkCode: "mtn", networkName: "MTN Ghana", code: "MTN-10GB-NOEXP", name: "10.0 GB Non-Expiry", dataAmountMb: 10240, validity: "Non-Expiry", priceGhs: 75, costGhs: 65, isPopular: true, isActive: true, displayOrder: 4 },
  { id: "MTN-20GB-NOEXP", networkCode: "mtn", networkName: "MTN Ghana", code: "MTN-20GB-NOEXP", name: "20.0 GB Non-Expiry", dataAmountMb: 20480, validity: "Non-Expiry", priceGhs: 140, costGhs: 125, isPopular: false, isActive: true, displayOrder: 5 },
  { id: "MTN-50GB-NOEXP", networkCode: "mtn", networkName: "MTN Ghana", code: "MTN-50GB-NOEXP", name: "50.0 GB Non-Expiry", dataAmountMb: 51200, validity: "Non-Expiry", priceGhs: 320, costGhs: 290, isPopular: false, isActive: true, displayOrder: 6 },
  { id: "MTN-100GB-NOEXP", networkCode: "mtn", networkName: "MTN Ghana", code: "MTN-100GB-NOEXP", name: "100.0 GB Non-Expiry", dataAmountMb: 102400, validity: "Non-Expiry", priceGhs: 580, costGhs: 530, isPopular: false, isActive: true, displayOrder: 7 },

  // Telecel Ghana
  { id: "TC-1GB-30D", networkCode: "telecel", networkName: "Telecel Ghana", code: "TC-1GB-30D", name: "1.0 GB (30 Days)", dataAmountMb: 1024, validity: "30 Days", priceGhs: 9, costGhs: 7.8, isPopular: false, isActive: true, displayOrder: 1 },
  { id: "TC-2.5GB-30D", networkCode: "telecel", networkName: "Telecel Ghana", code: "TC-2.5GB-30D", name: "2.5 GB (30 Days)", dataAmountMb: 2560, validity: "30 Days", priceGhs: 20, costGhs: 17.5, isPopular: true, isActive: true, displayOrder: 2 },
  { id: "TC-5GB-30D", networkCode: "telecel", networkName: "Telecel Ghana", code: "TC-5GB-30D", name: "5.0 GB (30 Days)", dataAmountMb: 5120, validity: "30 Days", priceGhs: 38, costGhs: 33, isPopular: true, isActive: true, displayOrder: 3 },
  { id: "TC-10GB-30D", networkCode: "telecel", networkName: "Telecel Ghana", code: "TC-10GB-30D", name: "10.0 GB (30 Days)", dataAmountMb: 10240, validity: "30 Days", priceGhs: 70, costGhs: 61, isPopular: true, isActive: true, displayOrder: 4 },
  { id: "TC-20GB-30D", networkCode: "telecel", networkName: "Telecel Ghana", code: "TC-20GB-30D", name: "20.0 GB (30 Days)", dataAmountMb: 20480, validity: "30 Days", priceGhs: 130, costGhs: 115, isPopular: false, isActive: true, displayOrder: 5 },
  { id: "TC-50GB-30D", networkCode: "telecel", networkName: "Telecel Ghana", code: "TC-50GB-30D", name: "50.0 GB (30 Days)", dataAmountMb: 51200, validity: "30 Days", priceGhs: 300, costGhs: 270, isPopular: false, isActive: true, displayOrder: 6 },

  // AT (AirtelTigo)
  { id: "AT-1.5GB-NOEXP", networkCode: "at", networkName: "AT (AirtelTigo)", code: "AT-1.5GB-NOEXP", name: "1.5 GB Big Time", dataAmountMb: 1536, validity: "Non-Expiry", priceGhs: 10, costGhs: 8, isPopular: false, isActive: true, displayOrder: 1 },
  { id: "AT-3GB-NOEXP", networkCode: "at", networkName: "AT (AirtelTigo)", code: "AT-3GB-NOEXP", name: "3.0 GB Big Time", dataAmountMb: 3072, validity: "Non-Expiry", priceGhs: 20, costGhs: 17, isPopular: true, isActive: true, displayOrder: 2 },
  { id: "AT-6GB-NOEXP", networkCode: "at", networkName: "AT (AirtelTigo)", code: "AT-6GB-NOEXP", name: "6.0 GB Big Time", dataAmountMb: 6144, validity: "Non-Expiry", priceGhs: 36, costGhs: 31, isPopular: true, isActive: true, displayOrder: 3 },
  { id: "AT-12GB-NOEXP", networkCode: "at", networkName: "AT (AirtelTigo)", code: "AT-12GB-NOEXP", name: "12.0 GB Big Time", dataAmountMb: 12288, validity: "Non-Expiry", priceGhs: 68, costGhs: 59, isPopular: true, isActive: true, displayOrder: 4 },
  { id: "AT-25GB-NOEXP", networkCode: "at", networkName: "AT (AirtelTigo)", code: "AT-25GB-NOEXP", name: "25.0 GB Big Time", dataAmountMb: 25600, validity: "Non-Expiry", priceGhs: 125, costGhs: 110, isPopular: false, isActive: true, displayOrder: 5 },
  { id: "AT-60GB-NOEXP", networkCode: "at", networkName: "AT (AirtelTigo)", code: "AT-60GB-NOEXP", name: "60.0 GB Big Time", dataAmountMb: 61440, validity: "Non-Expiry", priceGhs: 280, costGhs: 250, isPopular: false, isActive: true, displayOrder: 6 },
];
