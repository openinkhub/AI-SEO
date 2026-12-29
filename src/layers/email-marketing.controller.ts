import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmailMarketingService } from './email-marketing.service';

// Admin only: the four links (Business Profile, Guest Post, Admin Published Article, Editorial Article) for email marketing.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/email-marketing')
export class EmailMarketingController {
  constructor(private readonly service: EmailMarketingService) {}

  @Get('urls')
  urls() { return this.service.urls(); }
}
