import {
  BadRequestException,
  Controller,
  HttpException,
  HttpStatus,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CustomersService } from '../customers/customers.service';
import { OnboardingService } from '../onboarding/onboarding.service';
import { StorageService } from '../page-images/storage.service';

const MAX_BYTES = 2 * 1024 * 1024;

// The business logo is an image, so it is the one kind of upload that lives on the public domain
// (assets.openinkhub.io/logos/...). The file type is read from the file's own bytes, not its name or
// the browser's claim; SVG is refused (it can carry scripts).
function sniff(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length > 12 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

const hits = new Map<string, number[]>();
// Public onboarding link: at most 20 logo uploads per hour per link.
function throttle(key: string, max = 20): void {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 3600_000);
  if (recent.length >= max) throw new HttpException('Too many uploads. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
  recent.push(now);
  hits.set(key, recent);
}

@Controller('api/v1')
export class LogoController {
  constructor(
    private readonly storage: StorageService,
    private readonly customers: CustomersService,
    private readonly onboarding: OnboardingService,
  ) {}

  private async store(customerId: string, file: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file uploaded (expected multipart field "file").');
    if (file.size > MAX_BYTES) throw new BadRequestException('The logo is over 2 MB.');
    const kind = sniff(file.buffer);
    if (!kind) throw new BadRequestException('The logo must be a PNG, JPG or WebP image.');
    const base = (file.originalname || 'logo').replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'logo';
    const put = await this.storage.put(customerId, `${base}.${kind.ext}`, file.buffer, kind.mime, 'logos');
    return { url: put.url };
  }

  // Admin: Company Profile > Business Logo > Upload.
  @UseGuards(JwtAuthGuard)
  @Post('customers/:customerId/logo')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTES } }))
  async adminUpload(@Param('customerId') customerId: string, @UploadedFile() file: Express.Multer.File) {
    await this.customers.findOne(customerId);
    return this.store(customerId, file);
  }

  // Customer onboarding form (the emailed link's token is the credential).
  @Post('onboarding/:token/logo')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTES } }))
  async onboardingUpload(@Param('token') token: string, @UploadedFile() file: Express.Multer.File) {
    const customer = await this.onboarding.findByToken(token);
    throttle(customer.id);
    return this.store(customer.id, file);
  }
}
