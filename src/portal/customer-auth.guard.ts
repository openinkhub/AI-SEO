import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

// Customer tokens are signed with their own secret, so they can never pass the admin JwtAuthGuard (and the reverse).
@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const h: string = req.headers?.authorization || '';
    if (!h.startsWith('Bearer ')) throw new UnauthorizedException();
    try {
      const p = await this.jwt.verifyAsync(h.slice(7));
      if (p.role !== 'customer' || !p.sub) throw new Error('not a customer token');
      req.customerId = String(p.sub);
      return true;
    } catch { throw new UnauthorizedException(); }
  }
}
