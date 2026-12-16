import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersModule } from '../customers/customers.module';
import { NetworkController } from './network.controller';
import { NetworkArticle, NetworkArticleDoc } from './network-article.entity';
import { NetworkResult } from './network-result.entity';
import { NetworkService } from './network.service';

@Module({
  imports: [TypeOrmModule.forFeature([NetworkResult, NetworkArticle, NetworkArticleDoc]), CustomersModule],
  providers: [NetworkService],
  controllers: [NetworkController],
  exports: [NetworkService],
})
export class NetworkModule {}
