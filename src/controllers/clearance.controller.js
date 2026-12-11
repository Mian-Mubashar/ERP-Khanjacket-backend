const ClearanceService = require('../services/clearance.service');
const ApiResponse = require('../utils/apiResponse');

class ClearanceController {
  // Clearing Agent Khata Endpoints
  static async listAgents(req, res, next) {
    try {
      const agents = await ClearanceService.listAgents(req.query);
      return ApiResponse.success(res, agents, 'Clearing agents retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async createAgent(req, res, next) {
    try {
      const agent = await ClearanceService.createAgent(req.body, req.user);
      return ApiResponse.created(res, agent, 'Clearing agent Khata created successfully');
    } catch (error) {
      next(error);
    }
  }

  static async updateAgent(req, res, next) {
    try {
      const agent = await ClearanceService.updateAgent(req.params.id, req.body, req.user);
      return ApiResponse.success(res, agent, 'Clearing agent Khata updated successfully');
    } catch (error) {
      next(error);
    }
  }

  static async deleteAgent(req, res, next) {
    try {
      const result = await ClearanceService.deleteAgent(req.params.id, req.user);
      return ApiResponse.success(res, result, 'Clearing agent Khata deleted successfully');
    } catch (error) {
      next(error);
    }
  }

  static async recordAgentPayment(req, res, next) {
    try {
      const result = await ClearanceService.recordAgentPayment(req.params.id, req.body, req.user);
      return ApiResponse.created(res, result, 'Clearance agent payment recorded successfully');
    } catch (error) {
      next(error);
    }
  }

  static async create(req, res, next) {
    try {
      const clearance = await ClearanceService.createClearance(req.body, req.user);
      return ApiResponse.created(res, clearance, 'Container clearance bill created successfully');
    } catch (error) {
      next(error);
    }
  }

  static async list(req, res, next) {
    try {
      const list = await ClearanceService.listClearances(req.query);
      return ApiResponse.success(res, list, 'Clearance bills retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getOne(req, res, next) {
    try {
      const item = await ClearanceService.getClearanceById(req.params.id);
      return ApiResponse.success(res, item, 'Clearance bill retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async update(req, res, next) {
    try {
      const updated = await ClearanceService.updateClearance(req.params.id, req.body, req.user);
      return ApiResponse.success(res, updated, 'Clearance bill updated successfully');
    } catch (error) {
      next(error);
    }
  }

  static async delete(req, res, next) {
    try {
      const result = await ClearanceService.deleteClearance(req.params.id, req.user);
      return ApiResponse.success(res, result, 'Clearance bill deleted successfully');
    } catch (error) {
      next(error);
    }
  }

  static async recordPayment(req, res, next) {
    try {
      const result = await ClearanceService.recordPayment(req.params.id, req.body, req.user);
      return ApiResponse.created(res, result, 'Clearance payment recorded successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getPayments(req, res, next) {
    try {
      const payments = await ClearanceService.getPayments(req.params.id);
      return ApiResponse.success(res, payments, 'Clearance payment history retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async updatePayment(req, res, next) {
    try {
      const result = await ClearanceService.updatePayment(req.params.paymentId, req.body, req.user);
      return ApiResponse.success(res, result, 'Clearance payment updated successfully');
    } catch (error) {
      next(error);
    }
  }

  static async deletePayment(req, res, next) {
    try {
      const result = await ClearanceService.deletePayment(req.params.paymentId, req.user);
      return ApiResponse.success(res, result, 'Clearance payment deleted successfully');
    } catch (error) {
      next(error);
    }
  }
}

module.exports = ClearanceController;

