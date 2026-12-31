import { getStore } from '@netlify/blobs';
import { handleReport } from '../../lib/report-store.mjs';

export default async (request) => {
  // Netlify Blobs store; kredensial disuntik otomatis oleh runtime Netlify.
  const store = getStore({ name: 'cek-perangkat', consistency: 'strong' });
  return handleReport(request, store);
};

export const config = {
  path: '/api/report',
  method: ['GET', 'POST'],
};
