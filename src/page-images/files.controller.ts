import { Controller, Get, Param, Res } from '@nestjs/common';
import { FileLinksService } from './file-links.service';
import { StorageService } from './storage.service';

const TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
};

// Streams a private document for a valid, unexpired signed link. The link is the authorisation
// (admin panel and customer panel both get their links from authenticated routes).
@Controller('api/v1/files')
export class FilesController {
  constructor(
    private readonly links: FileLinksService,
    private readonly storage: StorageService,
  ) {}

  @Get(':token')
  async open(@Param('token') token: string, @Res() res: any) {
    const p = this.links.verify(token);
    const f = await this.storage.read(p.k);
    const ext = (p.k.split('.').pop() || '').toLowerCase();
    const type = TYPES[ext] || 'application/octet-stream';
    res.set({
      'Content-Type': type,
      'Content-Disposition': `inline; filename="${p.n.replace(/[^\w.\- ]/g, '_')}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
    });
    res.send(f.body);
  }
}
