import { initiateClientPayment } from '../../server/paymentService.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const result = await initiateClientPayment(req.body);
    return res.status(result.status).json(result.body);
  } catch (err) {
    return res
      .status(500)
      .json({ error: err instanceof Error ? err.message : 'Failed to initiate payment' });
  }
}
