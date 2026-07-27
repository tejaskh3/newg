import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { config } from './common/config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors();
  await app.listen(config.port);

  const log = new Logger('bootstrap');
  log.log(`API on http://localhost:${config.port}/v1/digests/latest`);
  log.log(
    config.cronEnabled
      ? `Nightly digest scheduled: "${config.cron}" (server local time)`
      : 'Cron disabled (DIGEST_CRON_ENABLED=false)',
  );
}

void bootstrap();
