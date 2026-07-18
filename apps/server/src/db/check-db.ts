import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as dotenv from 'dotenv';
import * as schema from '@shared/schema';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Загружаем переменные окружения только в development
// В production переменные должны быть установлены через Docker/систему
if (process.env.NODE_ENV !== "production") {
  dotenv.config({ path: resolve(__dirname, '../../.env') });
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool, { schema });

async function checkDatabase() {
  console.log('🔍 Проверка содержимого базы данных...\n');

  try {
    // Проверяем пользователей
    const users = await db.select().from(schema.users);
    console.log(`👥 Users: ${users.length} записей`);
    users.forEach(u => console.log(`   - ${u.fullName} (${u.email})`));

    // Проверяем организации
    const orgs = await db.select().from(schema.organizations);
    console.log(`\n🏢 Organizations: ${orgs.length} записей`);
    orgs.forEach(o => console.log(`   - ${o.name}`));

    // Проверяем роли
    const roles = await db.select().from(schema.roles);
    console.log(`\n🎭 Roles: ${roles.length} записей`);
    roles.forEach(r => console.log(`   - ${r.name} (org: ${r.organizationId || 'SYSTEM'})`));

    // Проверяем членов организации
    const members = await db.select().from(schema.organizationMembers);
    console.log(`\n👤 Organization Members: ${members.length} записей`);

    // Проверяем локации
    const locations = await db.select().from(schema.locations);
    console.log(`\n📍 Locations: ${locations.length} записей`);
    locations.forEach(l => console.log(`   - ${l.name}`));

    // Проверяем события
    const events = await db.select().from(schema.events);
    console.log(`\n📅 Events: ${events.length} записей`);

    // Проверяем member_locations
    const memberLocations = await db.select().from(schema.memberLocations);
    console.log(`\n🏢 Member Locations: ${memberLocations.length} записей`);

    console.log('\n✅ Проверка завершена!');
    
  } catch (error) {
    console.error('❌ Ошибка при проверке:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

checkDatabase();

