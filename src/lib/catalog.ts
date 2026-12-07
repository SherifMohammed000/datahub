export interface NetworkRecord {
  code: string;         // Matches networkKey: "YELLO" | "mtn_xpress" | "AT_PREMIUM" | "AT_BIGTIME" | "TELECEL"
  networkKey: string;   // Provider networkKey
  name: string;         // Display name
  tagline: string;
  primaryColor: string;
  prefixes: string[];
  requiresVerify: boolean;
  displayOrder: number;
  isActive: boolean;
}

export interface BundleRecord {
  id: string;
  network: string;       // Display network name e.g. "MTN"
  networkKey: string;    // "YELLO" | "mtn_xpress" | "AT_PREMIUM" | "AT_BIGTIME" | "TELECEL"
  code: string;
  name: string;
  capacity: string;      // Data amount in GB string, e.g. "1", "2.5", "5"
  dataAmountMb: number;
  validity: string;
  costPrice: number;
  sellingPrice: number;
  active: boolean;
  isPopular?: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_NETWORKS: NetworkRecord[] = [
  {
    code: "YELLO",
    networkKey: "YELLO",
    name: "MTN",
    tagline: "Standard MTN Data",
    primaryColor: "#FFCC00",
    prefixes: ["024", "025", "053", "054", "055", "059"],
    requiresVerify: false,
    displayOrder: 1,
    isActive: true,
  },
  {
    code: "mtn_xpress",
    networkKey: "mtn_xpress",
    name: "MTN XPRESS",
    tagline: "Express MTN Data",
    primaryColor: "#F59E0B",
    prefixes: ["024", "025", "053", "054", "055", "059"],
    requiresVerify: false,
    displayOrder: 2,
    isActive: false,
  },
  {
    code: "AT_PREMIUM",
    networkKey: "AT_PREMIUM",
    name: "AirtelTigo iShare",
    tagline: "AT Instant iShare",
    primaryColor: "#005696",
    prefixes: ["026", "027", "056", "057"],
    requiresVerify: false,
    displayOrder: 3,
    isActive: true,
  },
  {
    code: "AT_BIGTIME",
    networkKey: "AT_BIGTIME",
    name: "AirtelTigo Bigtime",
    tagline: "AT Bigtime Bulk",
    primaryColor: "#1D4ED8",
    prefixes: ["026", "027", "056", "057"],
    requiresVerify: false,
    displayOrder: 4,
    isActive: false,
  },
  {
    code: "TELECEL",
    networkKey: "TELECEL",
    name: "Telecel",
    tagline: "Telecel Ghana",
    primaryColor: "#E60000",
    prefixes: ["020", "050"],
    requiresVerify: false,
    displayOrder: 5,
    isActive: true,
  },
];
