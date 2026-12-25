import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

const spec = {
  openapi: '3.1.0',
  info: {
    title: 'Farvay public API',
    version: '0.1.0',
    description:
      'The same API the Farvay site and apps use. Prices are samples until launch. Requests, offers and bookings come in the next version.',
  },
  servers: [{ url: SITE_URL }],
  paths: {
    '/api/v1/transfers/prices': {
      get: {
        operationId: 'getTransferPrices',
        summary: 'Fixed prices for a private transfer in Baku, for the whole car, in AZN',
        parameters: [
          { name: 'from', in: 'query', schema: { type: 'string', default: 'gyd' }, description: 'Place id, e.g. gyd' },
          { name: 'to', in: 'query', schema: { type: 'string', default: 'city-centre' }, description: 'Place id' },
        ],
        responses: {
          '200': {
            description: 'Prices for every car class on this road',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['road', 'terms', 'prices'],
                  properties: {
                    road: { type: 'object' },
                    terms: { type: 'object' },
                    prices: {
                      type: 'array',
                      items: {
                        type: 'object',
                        required: ['car', 'level', 'name', 'people', 'price', 'currency', 'book'],
                        properties: {
                          car: { type: 'string', enum: ['sedan', 'suv', 'van'] },
                          level: { type: 'string', enum: ['economy', 'comfort', 'premium'] },
                          name: { type: 'string' },
                          people: { type: 'integer' },
                          bags: { type: 'integer' },
                          carYear: { type: 'string' },
                          inside: { type: 'string' },
                          price: { type: 'number' },
                          currency: { type: 'string', const: 'AZN' },
                          book: { type: 'string', description: 'Page address that opens this choice' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          '404': { description: 'No fixed price for this road (error.code = road_not_found)' },
        },
      },
    },
  },
};

export function GET() {
  return Response.json(spec);
}
