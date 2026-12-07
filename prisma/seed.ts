import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.ADMIN_EMAIL || "admin@tuappideal.store").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "Admin1234!";
  const passwordHash = await bcrypt.hash(password, 10);

  const superAdmin = await prisma.user.upsert({
    where: { email },
    update: {
      passwordHash,
      role: "SUPER_ADMIN",
      active: true,
      workspaceId: null,
    },
    create: {
      name: "Super Admin BOT WTS",
      email,
      passwordHash,
      role: "SUPER_ADMIN",
      active: true,
      workspaceId: null,
      avatarColor: "#4f46e5",
    },
  });

  console.log(`Seed limpio completado. SUPER_ADMIN listo: ${superAdmin.email}`);
}

main()
  .catch((err) => {
    console.error("Error en seed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
