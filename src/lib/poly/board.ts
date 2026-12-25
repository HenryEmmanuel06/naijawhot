/** The Naija Poly board: the real 40-space layout, corners at 0 / 10 / 20 / 30. */

export type SpaceKind = "go" | "property" | "railroad" | "utility" | "surprise" | "blessing" | "tax" | "jail" | "parking" | "gotojail";

export type Group = "brown" | "lblue" | "pink" | "orange" | "red" | "yellow" | "green" | "blue";

export interface Space {
  kind: SpaceKind;
  name: string;
  group?: Group;
  price?: number;
  rent?: number;
  /** Tax amount for `tax` spaces. */
  amount?: number;
}

export const BOARD_SIZE = 40;
export const GO = 0;
export const JAIL = 10;
export const FREE_PARKING = 20;
export const GO_TO_JAIL = 30;

export const GROUP_HEX: Record<Group, string> = {
  brown: "#955436",
  lblue: "#aae0fa",
  pink: "#d93a96",
  orange: "#f7922c",
  red: "#ed1b24",
  yellow: "#fef200",
  green: "#1fb25a",
  blue: "#1e4e9c",
};

/** Railroads: rent = ₦25 × 2^(owned-1). Utilities: rent = 4×dice (one owned) or 10×dice (both). */
export const RAILROAD_RENT = [25, 50, 100, 200];
export const UTILITY_MULT = [4, 10];

export const SPACES: Space[] = [
  { kind: "go", name: "GO" }, // 0
  { kind: "property", name: "Makoko", group: "brown", price: 60, rent: 2 },
  { kind: "blessing", name: "Community Chest" },
  { kind: "property", name: "Ajegunle", group: "brown", price: 60, rent: 4 },
  { kind: "tax", name: "Income Tax", amount: 200 },
  { kind: "railroad", name: "BRT Obalende", price: 200 },
  { kind: "property", name: "Onitsha", group: "lblue", price: 100, rent: 6 },
  { kind: "surprise", name: "Chance" },
  { kind: "property", name: "Aba", group: "lblue", price: 100, rent: 6 },
  { kind: "property", name: "Enugu", group: "lblue", price: 120, rent: 8 },
  { kind: "jail", name: "Kirikiri" }, // 10
  { kind: "property", name: "Ibadan", group: "pink", price: 140, rent: 10 },
  { kind: "utility", name: "NEPA", price: 150 },
  { kind: "property", name: "Oyo", group: "pink", price: 140, rent: 10 },
  { kind: "property", name: "Jos", group: "pink", price: 160, rent: 12 },
  { kind: "railroad", name: "Oshodi Interchange", price: 200 },
  { kind: "property", name: "Kaduna", group: "orange", price: 180, rent: 14 },
  { kind: "blessing", name: "Community Chest" },
  { kind: "property", name: "Kano", group: "orange", price: 180, rent: 14 },
  { kind: "property", name: "Benin City", group: "orange", price: 200, rent: 16 },
  { kind: "parking", name: "Free Parking" }, // 20
  { kind: "property", name: "Port Harcourt", group: "red", price: 220, rent: 18 },
  { kind: "surprise", name: "Chance" },
  { kind: "property", name: "Abeokuta", group: "red", price: 220, rent: 18 },
  { kind: "property", name: "Abuja", group: "red", price: 240, rent: 20 },
  { kind: "railroad", name: "Abuja–Kaduna Rail", price: 200 },
  { kind: "property", name: "Surulere", group: "yellow", price: 260, rent: 22 },
  { kind: "property", name: "Ikeja", group: "yellow", price: 260, rent: 22 },
  { kind: "utility", name: "Lagos Water Corp", price: 150 },
  { kind: "property", name: "Ikoyi", group: "yellow", price: 280, rent: 24 },
  { kind: "gotojail", name: "Go To Kirikiri" }, // 30
  { kind: "property", name: "Lekki", group: "green", price: 300, rent: 26 },
  { kind: "property", name: "Victoria Island", group: "green", price: 300, rent: 26 },
  { kind: "blessing", name: "Community Chest" },
  { kind: "property", name: "Asokoro", group: "green", price: 320, rent: 28 },
  { kind: "railroad", name: "MM Airport", price: 200 },
  { kind: "surprise", name: "Chance" },
  { kind: "property", name: "Eko Atlantic", group: "blue", price: 350, rent: 35 },
  { kind: "tax", name: "Luxury Tax", amount: 100 },
  { kind: "property", name: "Banana Island", group: "blue", price: 400, rent: 50 },
];

/** Group -> member space indices, for colour-set rent doubling. */
export const GROUPS: Record<Group, number[]> = { brown: [], lblue: [], pink: [], orange: [], red: [], yellow: [], green: [], blue: [] };
SPACES.forEach((s, i) => {
  if (s.group) GROUPS[s.group].push(i);
});

/** House/shop cost per colour set (real building prices). */
export const SHOP_COST: Record<Group, number> = {
  brown: 50,
  lblue: 50,
  pink: 100,
  orange: 100,
  red: 150,
  yellow: 150,
  green: 200,
  blue: 200,
};
/** 5th building is a hotel – real Monopoly uses 4 houses then a hotel. */
export const MAX_SHOPS = 5;
/** Rent multiplier for 0–4 houses + hotel; 0 buildings on a full set doubles the base rent instead. */
export const SHOP_RENT = [1, 5, 15, 40, 70, 90];

export interface CardEffect {
  text: string;
  /** Move to an absolute board index; passing GO collects the salary. */
  move?: number;
  /** Move back N spaces (never collects GO). */
  back?: number;
  collect?: number;
  pay?: number;
  /** Go straight to Kirikiri. */
  jail?: boolean;
  /** Keep this card to leave Kirikiri for free. */
  jailFree?: boolean;
  /** Collect from every other active player. */
  collectEach?: number;
}

export const SURPRISE: CardEffect[] = [
  { text: "Advance to GO – collect ₦200", move: GO },
  { text: "EFCC don catch you – go to Kirikiri!", jail: true },
  { text: "Speeding fine – pay ₦30", pay: 30 },
  { text: "Bank error in your favour – collect ₦150", collect: 150 },
  { text: "E reject you – move back 3 spaces", back: 3 },
  { text: "Advance to Banana Island", move: 39 },
  { text: "Advance to Onitsha", move: 6 },
  { text: "Pay school fees ₦100", pay: 100 },
];

export const BLESSING: CardEffect[] = [
  { text: "You won street lottery – collect ₦100", collect: 100 },
  { text: "Birthday! Every player gives you ₦30", collectEach: 30 },
  { text: "Hospital bill – pay ₦80", pay: 80 },
  { text: "Tax refund – collect ₦50", collect: 50 },
  { text: "Get out of Kirikiri free card", jailFree: true },
  { text: "Owambe time! Collect ₦20", collect: 20 },
];
