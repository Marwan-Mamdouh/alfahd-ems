import { DocumentBuilder } from '@nestjs/swagger';

export function createSwaggerDocumentConfig() {
  return new DocumentBuilder()
    .setTitle('Alfahd EMS API')
    .setDescription('The Alfahd EMS API documentation')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
}
