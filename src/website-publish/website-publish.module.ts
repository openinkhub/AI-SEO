import { Body, Controller, Delete, Get, Header, HttpCode, Module, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CustomerApisModule } from '../customer-apis/customer-apis.module';
import { WebsitePost } from './website-post.entity';
import { WebsitePublishService } from './website-publish.service';

// Admin > "Publish on openinkhub.io": articles, guest posts and business profiles for the company website. Staff logins only.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/website-posts')
export class WebsitePublishController {
  constructor(private readonly s: WebsitePublishService) {}
  @Get() @Header('Cache-Control', 'no-store') list() { return this.s.list(); }
  @Get(':id') @Header('Cache-Control', 'no-store') get(@Param('id', ParseUUIDPipe) id: string) { return this.s.get(id); }
  @Post() save(@Body() b: any, @Req() req: any) { return this.s.save(b, req.user?.id); }
  @Post(':id/publish') @HttpCode(202) publish(@Param('id', ParseUUIDPipe) id: string) { return this.s.publish(id); }
  @Get(':id/live') @Header('Cache-Control', 'no-store') live(@Param('id', ParseUUIDPipe) id: string) { return this.s.live(id); }
  @Post(':id/take-down') @HttpCode(202) takeDown(@Param('id', ParseUUIDPipe) id: string) { return this.s.takeDown(id); }
  @Delete(':id') remove(@Param('id', ParseUUIDPipe) id: string) { return this.s.remove(id); }
}

@Module({ imports: [TypeOrmModule.forFeature([WebsitePost]), CustomerApisModule], providers: [WebsitePublishService], controllers: [WebsitePublishController], exports: [WebsitePublishService] })
export class WebsitePublishModule {}
