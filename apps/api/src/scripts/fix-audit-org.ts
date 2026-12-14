import { prisma } from '../lib/prisma.js';

// Nhật ký cũ từng bị gán hết về tổ chức mặc định. Gán lại theo đối tượng thật của từng bản ghi.
async function main() {
  const a = await prisma.$executeRawUnsafe(
    `UPDATE audit_logs SET org_id = entity_id
     WHERE entity_type = 'Organization' AND entity_id IN (SELECT id FROM organizations)`,
  );
  const b = await prisma.$executeRawUnsafe(
    `UPDATE audit_logs l SET org_id = p.org_id
     FROM payment_requests p
     WHERE l.entity_type = 'PaymentRequest' AND l.entity_id = p.id`,
  );
  // Thao tác của chủ ứng dụng trên tổ chức đã bị xóa: không thuộc tổ chức nào
  const c = await prisma.$executeRawUnsafe(
    `UPDATE audit_logs SET org_id = NULL
     WHERE entity_type = 'Organization' AND entity_id NOT IN (SELECT id FROM organizations)`,
  );
  console.log(`Da sua: ${a} (to chuc), ${b} (thanh toan), ${c} (to chuc da xoa)`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
