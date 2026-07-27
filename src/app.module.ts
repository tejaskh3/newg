import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';

import { PrismaModule } from './prisma/prisma.module';
import { RssService } from './ingest/rss.service';
import { ArticleService } from './ingest/article.service';
import { YoutubeService } from './ingest/youtube.service';
import { RedditService } from './ingest/reddit.service';
import { IngestService } from './ingest/ingest.service';
import { ClaudeService } from './analyze/claude.service';
import { GeminiService } from './analyze/gemini.service';
import { LlmService } from './analyze/llm.types';
import { ClusterService } from './analyze/cluster.service';
import { FramingService } from './analyze/framing.service';
import { config } from './common/config';
import { PipelineService } from './pipeline/pipeline.service';
import { DigestService } from './digest/digest.service';
import { DigestController } from './digest/digest.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    PrismaModule,
  ],
  controllers: [DigestController],
  providers: [
    RssService,
    ArticleService,
    YoutubeService,
    RedditService,
    IngestService,
    GeminiService,
    ClaudeService,
    // Everything downstream injects LlmService and never names a provider.
    {
      provide: LlmService,
      useExisting: config.llmProvider === 'anthropic' ? ClaudeService : GeminiService,
    },
    ClusterService,
    FramingService,
    PipelineService,
    DigestService,
  ],
})
export class AppModule {}
