import { PrismaClient } from "@prisma/client";
import { seedDemo } from "../src/lib/seed/demo";

const prisma = new PrismaClient();

seedDemo(prisma)
  .then(() => {
    console.log("Seeded the Kiln & Co. demo store.");
    if (!process.env.SEED_OWNER_API_KEY) {
      console.log("No SEED_OWNER_API_KEY set. Create an API key from Admin → Settings after you sign in.");
    }
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
