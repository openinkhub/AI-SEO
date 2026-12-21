import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersModule } from '../customers/customers.module';
import { NetworkController } from './network.controller';
import { NetworkArticle, NetworkArticleDoc } from './network-article.entity';
import { NetworkResult } from './network-result.entity';
import { NetworkJob } from './network-job.entity';
import { NetworkSettings } from './network-settings.entity';
import { NetworkService } from './network.service';

@Module({
  imports: [TypeOrmModule.forFeature([NetworkResult, NetworkJob, NetworkArticle, NetworkArticleDoc, NetworkSettings]), forwardRef(() => CustomersModule)],
  providers: [NetworkService],
  controllers: [NetworkController],
  exports: [NetworkService],
})
export class NetworkModule {}
