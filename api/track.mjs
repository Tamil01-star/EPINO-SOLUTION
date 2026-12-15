import { trackProjectsByEmail } from '../server/inquiryService.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const result = await trackProjectsByEmail(req.query?.email);
    return res.status(result.status).json(result.body);
  } catch (err) {
    return res
      .status(500)
      .json({ error: err instanceof Error ? err.message : 'Failed to track project' });
  }
}
