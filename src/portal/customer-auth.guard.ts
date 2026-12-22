import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CustomerAccount } from './customer-account.entity';

// Customer tokens are signed with their own secret, so they can never pass the admin JwtAuthGuard (and the reverse).
@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, @InjectRepository(CustomerAccount) private readonly accounts: Repository<CustomerAccount>) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const h: string = req.headers?.authorization || '';
    if (!h.startsWith('Bearer ')) throw new UnauthorizedException();
    try {
      const p = await this.jwt.verifyAsync(h.slice(7));
      if (p.role !== 'customer' || !p.sub) throw new Error('not a customer token');
      // A password change or reset ends every session that was opened before it.
      if (p.aid) {
        const a = await this.accounts.findOne({ where: { id: String(p.aid) }, select: ['id', 'passwordChangedAt'] });
        if (a?.passwordChangedAt && Number(p.iat) < Math.floor(a.passwordChangedAt.getTime() / 1000)) throw new Error('session ended by a password change');
      }
      req.customerId = String(p.sub);
      return true;
    } catch { throw new UnauthorizedException(); }
  }
}
