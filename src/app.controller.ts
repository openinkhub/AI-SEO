import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { recentErrors } from './diag';

const STARTED = new Date();

@Controller()
export class AppController {
  @Get('api/v1/health')
  health() {
    return { status: 'ok', service: 'openinkhub-engine' };
  }

  // Admin only: how long the Engine has been up and what stray errors it caught (shows whether the hosting restarted it).
  @UseGuards(JwtAuthGuard)
  @Get('api/v1/health/diag')
  diag() {
    const m = process.memoryUsage();
    return { startedAt: STARTED.toISOString(), uptimeSeconds: Math.round(process.uptime()), rssMb: Math.round(m.rss / 1048576), heapMb: Math.round(m.heapUsed / 1048576), node: process.version, recentErrors };
  }
}
