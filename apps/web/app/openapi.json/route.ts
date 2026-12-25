import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

const idem = { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', minLength: 8, maxLength: 100 } };
const pid = { name: 'id', in: 'path', required: true, schema: { type: 'string' } };
const ok = { description: 'OK' };
const err = { description: 'Error: { error: { code, message, details? } }' };

const spec = {
  openapi: '3.1.0',
  info: {
    title: 'Farvay public API',
    version: '0.2.0',
    description:
      'The same API the Farvay site and apps use. Prices and companies are samples until launch. Sign in with an email code (POST /api/auth/email-otp/send-verification-otp, then /api/auth/sign-in/email-otp); the answer carries a session cookie and a `set-auth-token` header to send as `Authorization: Bearer <token>`. Every write needs an `Idempotency-Key` header. Errors are `{ error: { code, message, details? } }` with stable codes.',
  },
  servers: [{ url: SITE_URL }],
  components: { securitySchemes: { session: { type: 'http', scheme: 'bearer', description: 'Session token from sign-in (set-auth-token header), or the session cookie' } } },
  paths: {
    '/api/v1/transfers/requests': {
      post: {
        operationId: 'createTransferRequest',
        summary: 'Ask local drivers for offers (mode "offers"), or take the fixed price at once (mode "fixed")',
        security: [{ session: [] }],
        parameters: [idem],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['from', 'to', 'pickupAt'],
                properties: {
                  from: { type: 'string', example: 'Heydar Aliyev Airport (GYD)' },
                  to: { type: 'string', example: 'Fairmont Baku' },
                  pickupAt: { type: 'string', format: 'date-time', example: '2027-02-06T09:30:00+04:00' },
                  car: { type: 'string', enum: ['sedan', 'suv', 'van'], default: 'sedan' },
                  level: { type: 'string', enum: ['economy', 'comfort', 'premium'], default: 'economy' },
                  people: { type: 'integer', minimum: 1, maximum: 7 },
                  bags: { type: 'integer', minimum: 0 },
                  childSeats: { type: 'object', properties: { baby: { type: 'integer' }, toddler: { type: 'integer' }, booster: { type: 'integer' } } },
                  needs: { type: 'array', items: { type: 'string', enum: ['english', 'big_item', 'pet', 'wheelchair'] } },
                  flight: { type: 'string' },
                  note: { type: 'string' },
                  mode: { type: 'string', enum: ['offers', 'fixed'], default: 'offers' },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'The request; with mode "fixed", also its one offer' }, '401': err, '422': err },
      },
    },
    '/api/v1/transfers/requests/{id}': { get: { operationId: 'getTransferRequest', security: [{ session: [] }], parameters: [pid], responses: { '200': ok, '404': err } } },
    '/api/v1/transfers/requests/{id}/offers': {
      get: {
        operationId: 'listTransferOffers',
        summary: 'Offers so far, cheapest first. Ask again every few seconds until stillComing is false.',
        security: [{ session: [] }],
        parameters: [pid],
        responses: { '200': ok, '404': err },
      },
    },
    '/api/v1/transfers/offers/{id}/hold': {
      post: {
        operationId: 'holdTransferOffer',
        summary: 'Take an offer: its price is held for 15 minutes while the customer pays',
        security: [{ session: [] }],
        parameters: [pid, idem],
        requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { passengerName: { type: 'string' }, passengerPhone: { type: 'string', example: '+44 7700 900123' } } } } } },
        responses: { '201': ok, '404': err, '409': err },
      },
    },
    '/api/v1/bookings': { get: { operationId: 'listBookings', security: [{ session: [] }], responses: { '200': ok } } },
    '/api/v1/bookings/{id}': { get: { operationId: 'getBooking', security: [{ session: [] }], parameters: [pid], responses: { '200': ok, '404': err } } },
    '/api/v1/bookings/{id}/payment': {
      post: {
        operationId: 'startPayment',
        summary: 'Get continueUrl, the secure payment page. The customer pays there; Farvay never sees the card.',
        security: [{ session: [] }],
        parameters: [pid, idem],
        responses: { '201': ok, '404': err, '409': err },
      },
    },
    '/api/v1/bookings/{id}/cancel': {
      post: {
        operationId: 'cancelBooking',
        summary: 'Cancel. Paid bookings get all money back until the free cancellation time on the offer.',
        security: [{ session: [] }],
        parameters: [pid, idem],
        responses: { '200': ok, '404': err, '409': err },
      },
    },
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
