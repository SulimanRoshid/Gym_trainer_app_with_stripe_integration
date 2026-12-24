export type Tier = "Trainer" | "Senior" | "Elite";
export type Pack = 1 | 5 | 10;
export type Goal = "Strength" | "Fat loss" | "Mobility" | "Endurance" | "Boxing";
export type Trainer = {
  id: string;
  name: string;
  tier: Tier;
  area: string;
  gym: string;
  goals: Goal[];
  focus: string;
  years: number;
  bio: string;
  approach: string[];
  training: string[];
  img: string;
  /** Local start hours by weekday, Sunday first. */
  week: number[][];
};

/** Prices in pence. The server is the only place these are turned into a charge. */
export const PRICES: Record<Tier, Record<Pack, number>> = {
  Trainer: { 1: 4500, 5: 21000, 10: 39000 },
  Senior: { 1: 6000, 5: 28000, 10: 52000 },
  Elite: { 1: 8000, 5: 37500, 10: 70000 },
};
export const PACKS: Pack[] = [1, 5, 10];
export const GOALS: Goal[] = ["Strength", "Fat loss", "Mobility", "Endurance", "Boxing"];
export const TIERS: Tier[] = ["Trainer", "Senior", "Elite"];

const early = [6, 7, 8, 9, 12];
const late = [12, 16, 17, 18, 19];
const split = [7, 8, 12, 17, 18];
const sat = [9, 10, 11];

/** Sample profiles for the demo. None of these people exist. */
export const TRAINERS: Trainer[] = [
  { id: "daniel-okafor", name: "Daniel Okafor", tier: "Elite", area: "Shoreditch", gym: "Foundry Yard", goals: ["Strength", "Fat loss"], focus: "Barbell strength", years: 11, img: "/img/t1.webp",
    bio: "Daniel builds strong, confident lifters. Expect a clear plan, honest coaching on every rep, and numbers that keep moving.",
    approach: ["Movement check before you load the bar", "Four-week blocks with one clear target", "Technique video after each session"],
    training: ["Level 4 strength and conditioning", "Level 3 personal training", "First aid"], week: [[], early, split, early, split, early, sat] },
  { id: "theo-lindqvist", name: "Theo Lindqvist", tier: "Senior", area: "Peckham", gym: "Southpaw Rooms", goals: ["Boxing", "Endurance"], focus: "Boxing fitness", years: 8, img: "/img/t2.webp",
    bio: "Theo teaches proper boxing without the sparring. You will learn to move, breathe and hit pads with real snap.",
    approach: ["Footwork first, power second", "Rounds that scale to your fitness", "Wraps and gloves supplied"],
    training: ["Level 3 personal training", "Boxing coaching award", "First aid"], week: [[], late, late, split, late, late, sat] },
  { id: "priya-raman", name: "Priya Raman", tier: "Senior", area: "Islington", gym: "Stillpoint", goals: ["Mobility"], focus: "Mobility and recovery", years: 9, img: "/img/t3.webp",
    bio: "Priya helps desk-bound bodies move freely again, with patient, precise work on hips, shoulders and spine.",
    approach: ["A full range-of-motion check", "Short daily routines you will actually do", "Strength at the end of every range"],
    training: ["Level 3 personal training", "Level 3 yoga teaching", "First aid"], week: [[10, 11], split, early, split, early, [], []] },
  { id: "callum-reyes", name: "Callum Reyes", tier: "Trainer", area: "Hackney", gym: "Marsh Lane Track", goals: ["Endurance", "Fat loss"], focus: "Running and conditioning", years: 4, img: "/img/t4.webp",
    bio: "From a first 5K to a faster half marathon, Callum mixes track sessions with strength work that keeps you injury-free.",
    approach: ["Pace zones set from a simple test", "Track, tempo and strength in balance", "A weekly plan between sessions"],
    training: ["Level 3 personal training", "Run leadership award", "First aid"], week: [[9, 10], early, early, early, early, [], sat] },
  { id: "ines-duarte", name: "Inês Duarte", tier: "Trainer", area: "Brixton", gym: "Iron Assembly", goals: ["Fat loss", "Strength"], focus: "Kettlebell training", years: 5, img: "/img/t5.webp",
    bio: "One bell, a lot of options. Inês runs quick, full-body sessions that build strength and leave you energised.",
    approach: ["Hinge and swing done right", "Dense 45-minute work blocks", "A home plan needing one kettlebell"],
    training: ["Level 3 personal training", "Kettlebell instructor", "First aid"], week: [[], split, late, split, late, split, sat] },
  { id: "marcus-vale", name: "Marcus Vale", tier: "Elite", area: "Bermondsey", gym: "The Platform", goals: ["Strength"], focus: "Powerlifting", years: 14, img: "/img/t6.webp",
    bio: "Marcus coaches squat, bench and deadlift for first-timers and competitors alike, with calm cues and careful loading.",
    approach: ["Bar path review on every main lift", "Peaking plans for test days", "Loads based on how you feel that day"],
    training: ["Level 4 strength and conditioning", "Level 3 personal training", "First aid"], week: [[], late, early, late, early, late, []] },
  { id: "hana-sato", name: "Hana Sato", tier: "Senior", area: "Marylebone", gym: "Studio North", goals: ["Mobility", "Strength"], focus: "Pilates and core", years: 10, img: "/img/t7.webp",
    bio: "Hana blends mat Pilates with strength training for better posture, deeper core control and fewer niggles.",
    approach: ["Breath and alignment before load", "Small details, big changes", "Progress photos only if you want them"],
    training: ["Level 3 personal training", "Level 3 Pilates teaching", "First aid"], week: [[], early, split, early, split, early, []] },
  { id: "jordan-pike", name: "Jordan Pike", tier: "Trainer", area: "Stratford", gym: "Eastside Engine", goals: ["Fat loss", "Endurance"], focus: "High-intensity training", years: 3, img: "/img/t8.webp",
    bio: "Jordan keeps it fast, varied and fun. Ideal if you get bored easily and want to leave knowing you worked.",
    approach: ["Intervals matched to your heart rate", "A new session every time", "Scaled options for every move"],
    training: ["Level 3 personal training", "Group exercise teaching", "First aid"], week: [[10, 11], late, late, late, late, late, sat] },
  { id: "stefan-brandt", name: "Stefan Brandt", tier: "Elite", area: "Battersea", gym: "Riverside Rig", goals: ["Strength", "Mobility"], focus: "Calisthenics", years: 12, img: "/img/t9.webp",
    bio: "First pull-up or first muscle-up, Stefan breaks big bodyweight skills into steps you can win at every week.",
    approach: ["Skill practice while you are fresh", "Joint preparation built in", "Clear steps from beginner to advanced"],
    training: ["Level 4 strength and conditioning", "Level 3 personal training", "First aid"], week: [[], split, late, early, split, late, sat] },
];

/** Trainers anyone can book. */
export const listed = (id: string | undefined) => TRAINERS.find((t) => t.id === id);
/** Any trainer, including the private one inside a demo workspace, which is never listed or sold. */
export const trainer = (id: string | undefined): Trainer | undefined =>
  id?.startsWith("demo-") ? { ...TRAINERS[0]!, id, name: "Alex Morgan" } : listed(id);
export const isPack = (n: number): n is Pack => PACKS.includes(n as Pack);
export const price = (t: Trainer, pack: Pack) => PRICES[t.tier][pack];
export const gbp = (pence: number) => {
  const pounds = pence / 100;
  return "£" + (Number.isInteger(pounds) ? pounds.toLocaleString("en-GB") : pounds.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
};
export const packName = (p: Pack) => (p === 1 ? "Single session" : `${p}-session pack`);
