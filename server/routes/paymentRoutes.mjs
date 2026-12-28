import express from 'express';
import {
  createPaymentRequestAdmin,
  getAllPaymentsHistoryAdmin,
  getPaymentsForInquiryAdmin,
  handlePaymentWebhook,
  initiateClientPayment,
  updatePaymentRequestAdmin,
  verifyClientPayment,
} from '../paymentService.mjs';

export function createPaymentRouter(requireAdmin) {
  const router = express.Router();

  // Admin endpoints — strictly protected by requireAdmin
  router.get('/payments', requireAdmin, async (req, res) => {
    try {
      const result =
        req.query?.scope === 'all' || !req.query?.inquiryId
          ? await getAllPaymentsHistoryAdmin()
          : await getPaymentsForInquiryAdmin(req.query?.inquiryId);
      return res.status(result.status).json(result.body);
    } catch (err) {
      return res
        .status(500)
        .json({ error: err instanceof Error ? err.message : 'Failed to load payments' });
    }
  });

  router.post('/payments', requireAdmin, async (req, res) => {
    try {
      const result = await createPaymentRequestAdmin(req.body);
      return res.status(result.status).json(result.body);
    } catch (err) {
      return res
        .status(500)
        .json({ error: err instanceof Error ? err.message : 'Failed to create payment request' });
    }
  });

  const handlePatch = async (req, res) => {
    try {
      const paymentId = req.params.paymentId || req.query?.paymentId || req.body?.paymentId;
      const result = await updatePaymentRequestAdmin(paymentId, req.body);
      return res.status(result.status).json(result.body);
    } catch (err) {
      return res
        .status(500)
        .json({ error: err instanceof Error ? err.message : 'Failed to update payment request' });
    }
  };

  router.patch('/payments', requireAdmin, handlePatch);
  router.patch('/payments/:paymentId', requireAdmin, handlePatch);

  // Client-facing gateway initiation & verification endpoints (ownership verified server-side)
  router.post('/payments/initiate', async (req, res) => {
    try {
      const result = await initiateClientPayment(req.body);
      return res.status(result.status).json(result.body);
    } catch (err) {
      return res
        .status(500)
        .json({ error: err instanceof Error ? err.message : 'Failed to initiate payment' });
    }
  });

  router.post('/payments/verify', async (req, res) => {
    try {
      const result = await verifyClientPayment(req.body);
      return res.status(result.status).json(result.body);
    } catch (err) {
      return res
        .status(500)
        .json({ error: err instanceof Error ? err.message : 'Failed to verify payment' });
    }
  });

  // Payment gateway webhook endpoint (verifies cryptographic signature before trusting payload)
  router.post('/payments/webhook', async (req, res) => {
    try {
      const rawBody =
        typeof req.rawBody === 'string' ? req.rawBody : JSON.stringify(req.body || {});
      const result = await handlePaymentWebhook({
        headers: req.headers,
        rawBody,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      return res
        .status(500)
        .json({ error: err instanceof Error ? err.message : 'Webhook processing failed' });
    }
  });

  return router;
}
