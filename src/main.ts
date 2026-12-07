import { MikroORM } from '@mikro-orm/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { AppModule } from './app.module';
import { StorageService } from './storage/storage.service';

async function bootstrap() {
  // rawBody is needed to verify payment provider webhook signatures
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  const configService = app.get(ConfigService);

  if (configService.get('RUN_MIGRATIONS') === 'true') {
    const applied = await app.get(MikroORM).getMigrator().up();

    console.log(`🗃️  Applied ${applied.length} migration(s)`);
  }

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // API prefix
  const apiPrefix = configService.get('API_PREFIX', 'api');

  app.setGlobalPrefix(apiPrefix);

  // Local file storage (STORAGE_DRIVER=local) is served straight from disk
  const storage = app.get(StorageService);

  if (storage.usesLocalDisk) {
    app.useStaticAssets(storage.localDir, {
      prefix: '/uploads/',
      maxAge: '365d',
      immutable: true,
    });
  }

  // CORS configuration
  app.enableCors({
    origin: true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // Swagger documentation
  if (configService.get('NODE_ENV') !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('Multi-tenant EPOS API')
      .setDescription('Multi-tenant Electronic Point of Sale system API')
      .setVersion('1.0')
      .addBearerAuth()
      .addTag('Authentication')
      .addTag('Business')
      .addTag('Items')
      .addTag('Orders')
      .addTag('Payments')
      .addTag('Notifications')
      .build();

    const document = SwaggerModule.createDocument(app, config);

    SwaggerModule.setup(`${apiPrefix}/docs`, app, document);
  }

  const port = configService.get('PORT', 3011);

  await app.listen(port);

  console.log(
    `🚀 Application is running on: http://localhost:${port}/${apiPrefix}`,
  );
  if (configService.get('NODE_ENV') !== 'production') {
    console.log(
      `📚 Swagger documentation: http://localhost:${port}/${apiPrefix}/docs`,
    );
  }
}

bootstrap();
