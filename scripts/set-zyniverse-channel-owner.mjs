import { PrismaClient } from '@prisma/client';

const email = process.env.OWNER_EMAIL || 'animaxparth@gmail.com';
const slug = process.env.CHANNEL_SLUG || 'zyniverse';

const prisma = new PrismaClient();

async function main() {
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { id: true, email: true, username: true },
  });
  if (!user) {
    throw new Error(`User not found for email: ${email}. Login once with this email first, then rerun.`);
  }

  const channel = await prisma.channel.findUnique({
    where: { slug },
    select: { id: true, slug: true, name: true, ownerId: true },
  });
  if (!channel) {
    throw new Error(`Channel not found for slug: ${slug}`);
  }

  const updated = await prisma.channel.update({
    where: { slug },
    data: { ownerId: user.id },
    select: { id: true, slug: true, name: true, ownerId: true },
  });

  console.log('Updated channel owner:');
  console.log({ channel: updated, owner: user });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
