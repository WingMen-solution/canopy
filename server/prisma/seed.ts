// Idempotent seed: point-action config + store catalog. Values are
// placeholders pending confirmation (spec §7).
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const ACTIONS = [
  { actionKey: "content_created", label: "Created content", pointValue: 20, dailyLimit: 5 },
  { actionKey: "engagement_threshold", label: "Engagement milestone", pointValue: 10, dailyLimit: 10 },
  { actionKey: "invite_signup", label: "Invited a new member", pointValue: 40, dailyLimit: null },
  { actionKey: "streak", label: "Daily check-in", pointValue: 5, dailyLimit: 1 },
];

const STORE_ITEMS = [
  { name: "Gold Star Sticker", description: "A shiny gold star for your profile.", pointCost: 50, itemType: "sticker", stock: null },
  { name: "Rocket Sticker", description: "You're going places.", pointCost: 75, itemType: "sticker", stock: null },
  { name: "24h Shout-out", description: "Your profile featured on the network for a day.", pointCost: 200, itemType: "shoutout", stock: null },
  { name: "Network Analytics (30 days)", description: "Advanced insight into your reward tree and connections.", pointCost: 300, itemType: "feature", stock: null },
  { name: "Founder's Badge", description: "Limited-edition profile badge.", pointCost: 500, itemType: "content", stock: 100 },
];

async function main() {
  for (const action of ACTIONS) {
    await prisma.pointAction.upsert({
      where: { actionKey: action.actionKey },
      update: { label: action.label, pointValue: action.pointValue, dailyLimit: action.dailyLimit },
      create: action,
    });
  }
  for (const item of STORE_ITEMS) {
    const existing = await prisma.storeItem.findFirst({ where: { name: item.name } });
    if (!existing) await prisma.storeItem.create({ data: item });
  }
  console.log("Seeded point actions and store items.");
}

main().finally(() => prisma.$disconnect());
