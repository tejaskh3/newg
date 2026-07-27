import { Controller, Get, Header, Param, Post, Query } from '@nestjs/common';
import { DigestService, type DigestDto } from './digest.service';
import { PipelineService } from '../pipeline/pipeline.service';
import { renderMarkdown } from './render';

/**
 * Versioned from day one so a mobile client built later isn't pinned to
 * whatever shape v1 happened to have.
 */
@Controller('v1')
export class DigestController {
  constructor(
    private readonly digests: DigestService,
    private readonly pipeline: PipelineService,
  ) {}

  /** The one endpoint a client actually needs. */
  @Get('digests/latest')
  latest(): Promise<DigestDto> {
    return this.digests.latest();
  }

  @Get('digests/today')
  today(): Promise<DigestDto> {
    return this.digests.today();
  }

  @Get('digests')
  list(@Query('limit') limit?: string) {
    return this.digests.listDates(limit ? Number(limit) : 30);
  }

  /**
   * Same content as /latest, pre-rendered — for the email/Telegram path.
   * Must stay above the `:date` route or the wildcard swallows it.
   */
  @Get('digests/latest.md')
  @Header('content-type', 'text/markdown; charset=utf-8')
  async latestMarkdown(): Promise<string> {
    return renderMarkdown(await this.digests.latest());
  }

  @Get('digests/:date')
  byDate(@Param('date') date: string): Promise<DigestDto> {
    return this.digests.byDate(date);
  }

  /** Manual trigger. Handy while iterating; the cron does this nightly. */
  @Post('digests/run')
  async run() {
    const result = await this.pipeline.run();
    return { date: result.date, status: result.status, topics: result.topicCount };
  }
}
