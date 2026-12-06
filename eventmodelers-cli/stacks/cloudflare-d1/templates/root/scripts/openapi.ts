import { writeFileSync } from 'node:fs';
import swaggerJsdoc from 'swagger-jsdoc';

// Workers cannot read source files at runtime, so the OpenAPI document is built
// ahead of time from the @openapi JSDoc blocks in every slice's routes.ts and
// bundled into the Worker (served at /swagger.json and /api-docs).
const document = swaggerJsdoc({
  definition: {
    openapi: '3.0.0',
    info: { title: 'API', version: '1.0.0' },
    servers: [{ url: 'http://localhost:8787', description: 'Local development' }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
    },
  },
  apis: ['./src/slices/**/routes.ts'],
});

writeFileSync('src/common/openapi.json', `${JSON.stringify(document, null, 2)}\n`);
