const AuthService = require('../services/auth.service');
const ApiResponse = require('../utils/apiResponse');

class AuthController {
  static async login(req, res, next) {
    try {
      const { email, password } = req.body;
      const result = await AuthService.login(email, password);
      return ApiResponse.success(res, result, 'Login successful');
    } catch (error) {
      next(error);
    }
  }

  static async register(req, res, next) {
    try {
      const user = await AuthService.register(req.body, req.user);
      return ApiResponse.created(res, user, 'User registered successfully');
    } catch (error) {
      next(error);
    }
  }

  static async switchRole(req, res, next) {
    try {
      const { role } = req.body;
      const result = await AuthService.switchRole(req.user.id, role, req.user);
      return ApiResponse.success(res, result, `Role switched to ${role} successfully`);
    } catch (error) {
      next(error);
    }
  }

  static async getMe(req, res, next) {
    try {
      const user = await AuthService.getMe(req.user.id, req.user);
      return ApiResponse.success(res, user, 'Profile retrieved');
    } catch (error) {
      next(error);
    }
  }

  static async updateProfile(req, res, next) {
    try {
      const { name, avatar } = req.body;
      const updatedUser = await AuthService.updateProfile(req.user.id, { name, avatar }, req.user);
      return ApiResponse.success(res, updatedUser, 'Profile updated successfully');
    } catch (error) {
      next(error);
    }
  }

  static async deleteAccount(req, res, next) {
    try {
      const password = req.body?.password || null;
      const result = await AuthService.deleteAccount(req.user.id, password, req.user);
      return ApiResponse.success(res, result, 'Your account has been permanently deleted');
    } catch (error) {
      next(error);
    }
  }

  static async publicDeleteAccount(req, res, next) {
    try {
      const { email, password } = req.body;
      const result = await AuthService.deleteAccountByCredentials(email, password);
      return ApiResponse.success(res, result, 'Your account has been permanently deleted');
    } catch (error) {
      next(error);
    }
  }
}

module.exports = AuthController;
