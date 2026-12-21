import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { DiagService, counters, recentErrors } from './diag';

const STARTED = new Date();

@Controller()
export class AppController {
  constructor(private readonly diagService: DiagService) {}

  @Get('api/v1/health')
  health() {
    return { status: 'ok', service: 'openinkhub-engine' };
  }

  // Admin only: how long the Engine has been up, what stray errors it caught, and the last starts with how each ended
  // (shows whether the hosting restarted it, and after how long / how many requests / how much memory).
  @UseGuards(JwtAuthGuard)
  @Get('api/v1/health/diag')
  async diag() {
    const m = process.memoryUsage();
    return {
      startedAt: STARTED.toISOString(), uptimeSeconds: Math.round(process.uptime()), rssMb: Math.round(m.rss / 1048576), heapMb: Math.round(m.heapUsed / 1048576),
      requests: counters.requests, node: process.version, recentErrors, starts: await this.diagService.recent(15),
    };
  }
}
