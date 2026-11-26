import '@fastify/jwt';
import type { FastifyReply, FastifyRequest } from 'fastify';

export type RoleName = 'ADMIN' | 'HR' | 'MANAGER' | 'EMPLOYEE';

// Khai báo cho TypeScript biết token chứa những gì
declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; role: RoleName };
    user: { sub: string; role: RoleName; iat: number; exp: number };
  }
}

// Cổng 1: token hợp lệ thì cho đi tiếp, sai thì trả 401
export async function authenticate(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
  } catch {
    return reply.code(401).send({ message: 'Chua dang nhap hoac token het han' });
  }
}

// Cổng 2: chỉ cho những vai trò được liệt kê đi qua, còn lại trả 403.
// Phải đặt SAU authenticate (vì cần request.user do authenticate tạo ra).
export function requireRole(...allowed: RoleName[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!allowed.includes(request.user.role)) {
      return reply
        .code(403)
        .send({ message: 'Ban khong co quyen thuc hien thao tac nay' });
    }
  };
}