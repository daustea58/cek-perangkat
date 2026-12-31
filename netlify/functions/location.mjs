import { handleLocation } from '../../lib/report-store.mjs';

export default async (request) => handleLocation(request);

export const config = {
  path: '/api/location',
  method: ['GET'],
};
