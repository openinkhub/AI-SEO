import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from '../projects/project.entity';
import { Customer } from '../customers/customer.entity';
import { CustomerApisModule } from '../customer-apis/customer-apis.module';
import { WpApiKeyGuard } from '../wp-integration/wp-api-key.guard';
import { ProjectLayer } from './project-layer.entity';
import { LayersService } from './layers.service';
import { LayersController } from './layers.controller';
import { LayerImportService } from './layer-import.service';
import { LayerImportController } from './layer-import.controller';
import { LayerClearService } from './layer-clear.service';
import { LayerClearController } from './layer-clear.controller';
import { Layer4Keyword, Layer4Platform } from './layer4.entities';
import { Layer4Service } from './layer4.service';
import { Layer4Controller } from './layer4.controller';
import { WpLayer4Controller } from './wp-layer4.controller';
import { Layer5Platform, Layer5Prompt } from './layer5.entities';
import { Layer5Service } from './layer5.service';
import { Layer5Controller } from './layer5.controller';
import { WpLayer5Controller } from './wp-layer5.controller';
import { Layer6Keyword, Layer6Platform } from './layer6.entities';
import { Layer6Service } from './layer6.service';
import { Layer6Controller } from './layer6.controller';
import { WpLayer6Controller } from './wp-layer6.controller';
import { Layer7Question, Layer7State } from './layer7.entities';
import { Layer7Service } from './layer7.service';
import { Layer7Controller } from './layer7.controller';
import { WpLayer7Controller } from './wp-layer7.controller';
import { Layer8Item, Layer8Platform } from './layer8.entities';
import { Layer8Service } from './layer8.service';
import { Layer8Controller } from './layer8.controller';
import { WpLayer8Controller } from './wp-layer8.controller';
import { Layer9Faq, Layer9Platform } from './layer9.entities';
import { Layer9Service } from './layer9.service';
import { Layer9Controller } from './layer9.controller';
import { WpLayer9Controller } from './wp-layer9.controller';
import { Layer10Platform, Layer10Quora } from './layer10.entities';
import { Layer10Service } from './layer10.service';
import { Layer10Controller } from './layer10.controller';
import { WpLayer10Controller } from './wp-layer10.controller';
import { ConsolidatedRecord } from './consolidation.entities';
import { Layer11Keyword, Layer11State } from './layer11.entities';
import { Layer11Service } from './layer11.service';
import { Layer11Controller, WpLayer11Controller } from './layer11.controller';
import { ConsolidationService } from './consolidation.service';
import { ConsolidationController, WpConsolidationController } from './consolidation.controller';
import { Layer11Master, Layer12Row, Layer12State, Layer13Row, Layer14Row } from './layer12.entities';
import { Layer11MasterService } from './layer11master.service';
import { Layer12Service } from './layer12.service';
import { Layer12ImportService } from './layer12.import';
import { Layer13Service } from './layer13.service';
import { Layer14Service } from './layer14.service';
import { ClusterArticle, ClusterPageRow } from './layer15.entities';
import { WebsitePage } from '../page-images/website-page.entity';
import { Layer15Service } from './layer15.service';
import { Layer31Post } from './layer31.entities';
import { Layer31Service } from './layer31.service';
import { GuestSheetService } from './guest-sheet.service';
import { Layer31Controller, WpLayer31Controller, Layer32Controller, WpLayer32Controller, Layer33Controller, WpLayer33Controller, Layer34Controller, WpLayer34Controller } from './layer31.controller';
import { NetworkModule } from '../network/network.module';
import { Layer30Service } from './layer30.service';
import { Layer30CheckService } from './layer30-check.service';
import { Layer30Check } from './layer30-check.entity';
import { Layer30Controller, WpLayer30Controller } from './layer30.controller';
import { NetworkResult } from '../network/network-result.entity';
import { Layer15Controller, WpLayer15Controller, WpLayer16Controller, WpLayer17Controller } from './layer15.controller';
import { Layer12Controller, WpLayer12Controller, WpLayer13Controller, WpLayer14Controller } from './layer12.controller';
import { WpLayerCopy, WpLayerRow } from './wp-layer-copy.entities';
import { WpLayerCopyService } from './wp-layer-copy.service';
import { WpLayerCopyController, WpLayer18Controller, WpLayer19Controller, WpLayer20Controller } from './wp-layer-copy.controller';
import { LayerAutomation } from './layer-automation';
import { WebsiteBlog } from './website-blog.entity';
import { WebsiteBlogService } from './website-blog.service';
import { Layer21Controller, Layer22Controller, WpLayer21Controller, WpLayer22Controller } from './website-blog.controller';
import { WebsiteBlogPublisher } from './website-blog-publisher.service';
import { TierBlog } from './tier-blog.entity';
import { TierBlogService } from './tier-blog.service';
import { TierBlogController, WpLayer23Controller, WpLayer24Controller, WpLayer25Controller } from './tier-blog.controller';
import { ResearchPublishService } from './research-publish.service';
import { WpResearchPublishController } from './research-publish.controller';

@Module({
  imports: [forwardRef(() => NetworkModule), TypeOrmModule.forFeature([Layer31Post, Layer30Check, NetworkResult, TierBlog, WebsiteBlog, ProjectLayer, Project, Customer, Layer4Keyword, Layer4Platform, Layer5Prompt, Layer5Platform, Layer6Keyword, Layer6Platform, Layer7Question, Layer7State, Layer8Item, Layer8Platform, Layer9Faq, Layer9Platform, Layer10Quora, Layer10Platform, ConsolidatedRecord, Layer11Keyword, Layer11State, Layer11Master, Layer12Row, Layer12State, Layer13Row, Layer14Row, ClusterArticle, ClusterPageRow, WebsitePage, WpLayerCopy, WpLayerRow]), CustomerApisModule],
  providers: [LayerClearService, LayerImportService, Layer31Service, GuestSheetService, Layer30Service, Layer30CheckService, LayersService, TierBlogService, WebsiteBlogService, WebsiteBlogPublisher, ResearchPublishService, Layer4Service, Layer5Service, Layer6Service, Layer7Service, Layer8Service, Layer9Service, Layer10Service, ConsolidationService, Layer11Service, Layer11MasterService, Layer12Service, Layer12ImportService, Layer13Service, Layer14Service, Layer15Service, WpLayerCopyService, LayerAutomation, WpApiKeyGuard],
  controllers: [LayerClearController, LayerImportController, LayersController, TierBlogController, WpLayer23Controller, WpLayer24Controller, WpLayer25Controller, Layer21Controller, Layer22Controller, WpLayer21Controller, WpLayer22Controller, WpResearchPublishController, Layer4Controller, WpLayer4Controller, Layer5Controller, WpLayer5Controller, Layer6Controller, WpLayer6Controller, Layer7Controller, WpLayer7Controller, Layer8Controller, WpLayer8Controller, Layer9Controller, WpLayer9Controller, Layer10Controller, WpLayer10Controller, ConsolidationController, WpConsolidationController, Layer11Controller, WpLayer11Controller, Layer12Controller, WpLayer12Controller, WpLayer13Controller, WpLayer14Controller, Layer15Controller, WpLayer15Controller, WpLayer16Controller, WpLayer17Controller, WpLayerCopyController, WpLayer18Controller, WpLayer19Controller, WpLayer20Controller, Layer30Controller, WpLayer30Controller, Layer31Controller, WpLayer31Controller, Layer32Controller, WpLayer32Controller, Layer33Controller, WpLayer33Controller, Layer34Controller, WpLayer34Controller],
  exports: [LayersService, TierBlogService, WebsiteBlogService, Layer4Service, Layer5Service, Layer6Service, Layer7Service, Layer8Service, Layer9Service, Layer10Service, ConsolidationService, Layer11Service, Layer11MasterService, Layer12Service, Layer13Service, Layer14Service, Layer15Service, WpLayerCopyService],
})
export class LayersModule {}
