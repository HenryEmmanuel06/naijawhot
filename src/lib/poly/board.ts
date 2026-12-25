/** The Naija Poly board: 28 spaces, 8 per side, corners at 0 / 7 / 14 / 21. */

export type SpaceKind = "go" | "property" | "surprise" | "blessing" | "tax" | "jail" | "parking" | "gotojail";

export type Group = "brown" | "lblue" | "pink" | "orange" | "red" | "green" | "blue";

export interface Space {
  kind: SpaceKind;
  name: string;
  group?: Group;
  price?: number;
  rent?: number;
  /** Tax amount for `tax` spaces. */
  amount?: number;
}

export const BOARD_SIZE = 28;
export const GO = 0;
export const JAIL = 7;
export const FREE_PARKING = 14;
export const GO_TO_JAIL = 21;

export const GROUP_HEX: Record<Group, string> = {
  brown: "#955436",
  lblue: "#aae0fa",
  pink: "#d93a96",
  orange: "#f7922c",
  red: "#ed1b24",
  green: "#1fb25a",
  blue: "#1e4e9c",
};

export const SPACES: Space[] = [
  { kind: "go", name: "GO" },
  { kind: "property", name: "Makoko", group: "brown", price: 60, rent: 4 },
  { kind: "blessing", name: "Community Chest" },
  { kind: "property", name: "Ajegunle", group: "brown", price: 60, rent: 4 },
  { kind: "tax", name: "Income Tax", amount: 150 },
  { kind: "property", name: "Onitsha", group: "lblue", price: 100, rent: 8 },
  { kind: "surprise", name: "Chance" },
  { kind: "jail", name: "Kirikiri" },
  { kind: "property", name: "Aba", group: "lblue", price: 100, rent: 8 },
  { kind: "property", name: "Enugu", group: "lblue", price: 120, rent: 10 },
  { kind: "tax", name: "NEPA Bill", amount: 75 },
  { kind: "property", name: "Ibadan", group: "pink", price: 140, rent: 12 },
  { kind: "property", name: "Oyo", group: "pink", price: 140, rent: 12 },
  { kind: "property", name: "Jos", group: "pink", price: 160, rent: 14 },
  { kind: "parking", name: "Free Parking" },
  { kind: "property", name: "Kaduna", group: "orange", price: 180, rent: 16 },
  { kind: "surprise", name: "Chance" },
  { kind: "property", name: "Kano", group: "orange", price: 180, rent: 16 },
  { kind: "property", name: "Benin City", group: "orange", price: 200, rent: 18 },
  { kind: "blessing", name: "Community Chest" },
  { kind: "property", name: "Port Harcourt", group: "red", price: 220, rent: 20 },
  { kind: "gotojail", name: "Go To Kirikiri" },
  { kind: "property", name: "Abuja", group: "red", price: 240, rent: 22 },
  { kind: "surprise", name: "Chance" },
  { kind: "property", name: "Lekki", group: "green", price: 280, rent: 26 },
  { kind: "property", name: "Victoria Island", group: "green", price: 300, rent: 28 },
  { kind: "property", name: "Eko Atlantic", group: "blue", price: 320, rent: 35 },
  { kind: "property", name: "Banana Island", group: "blue", price: 360, rent: 45 },
];

/** Group -> member space indices, for colour-set rent doubling. */
export const GROUPS: Record<Group, number[]> = { brown: [], lblue: [], pink: [], orange: [], red: [], green: [], blue: [] };
SPACES.forEach((s, i) => {
  if (s.group) GROUPS[s.group].push(i);
});

/** Cost of one shop on each colour set (max 3 per property). */
export const SHOP_COST: Record<Group, number> = {
  brown: 50,
  lblue: 50,
  pink: 80,
  orange: 80,
  red: 120,
  green: 120,
  blue: 150,
};
export const MAX_SHOPS = 4; // the 4th building is a hotel
/** Rent multiplier for 0–4 buildings; 0 buildings on a full set doubles the base rent instead. */
export const SHOP_RENT = [1, 4, 10, 18, 30];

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
  { text: "Advance to Banana Island", move: 27 },
  { text: "Advance to Onitsha", move: 5 },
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
