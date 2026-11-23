// Make someone an administrator (or turn them back into a normal user).
//
//   npm run user:role -- ada@example.com admin
//   npm run user:role -- ada@example.com user
//
// Administrators can open the System Status page. Runs against the database in
// server/.env (DATABASE_URL), so it changes real accounts: check the email.
import { prisma } from '../config/db'
import { recordAudit } from '../services/audit'

async function main() {
  const [email, role] = process.argv.slice(2)
  if (!email || (role !== 'admin' && role !== 'user')) {
    console.error('Usage: npm run user:role -- <email> <admin|user>')
    process.exit(1)
  }
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } })
  if (!user) {
    console.error(`No account with the email ${email}.`)
    process.exit(1)
  }
  await prisma.user.update({ where: { id: user.id }, data: { role } })
  await recordAudit(null, {
    action: 'user.role_changed',
    userId: user.id,
    metadata: { from: user.role, to: role, via: 'cli' },
  })
  console.log(`${user.email} is now ${role === 'admin' ? 'an administrator' : 'a normal user'}.`)
}

main()
  .catch((err: unknown) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
