import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module';
import { OnboardingModule } from '../onboarding/onboarding.module';
import { PageImagesModule } from '../page-images/page-images.module';
import { LogoController } from './logo.controller';

@Module({
  imports: [CustomersModule, OnboardingModule, PageImagesModule],
  controllers: [LogoController],
})
export class LogoModule {}
