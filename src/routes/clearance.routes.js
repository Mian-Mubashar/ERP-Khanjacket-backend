const express = require('express');
const ClearanceController = require('../controllers/clearance.controller');
const { authenticate } = require('../middlewares/auth');

const router = express.Router();

router.use(authenticate);

// Clearing Agent Khata routes (must stay above /:id routes)
router.get('/agents', ClearanceController.listAgents);
router.post('/agents', ClearanceController.createAgent);
router.put('/agents/:id', ClearanceController.updateAgent);
router.delete('/agents/:id', ClearanceController.deleteAgent);
router.post('/agents/:id/payments', ClearanceController.recordAgentPayment);

router.post('/', ClearanceController.create);
router.get('/', ClearanceController.list);
router.get('/:id', ClearanceController.getOne);
router.put('/:id', ClearanceController.update);
router.delete('/:id', ClearanceController.delete);

// Payment endpoints (Khata Adaigi)
router.post('/:id/payments', ClearanceController.recordPayment);
router.get('/:id/payments', ClearanceController.getPayments);
router.put('/payments/:paymentId', ClearanceController.updatePayment);
router.delete('/payments/:paymentId', ClearanceController.deletePayment);

module.exports = router;

