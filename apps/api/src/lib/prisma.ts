import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('Thieu DATABASE_URL trong file .env');
}

// Adapter = "trình điều khiển" giúp Prisma nói chuyện với PostgreSQL
const adapter = new PrismaPg({ connectionString });

// Tạo MỘT đối tượng Prisma dùng chung cho cả ứng dụng
export const prisma = new PrismaClient({ adapter });