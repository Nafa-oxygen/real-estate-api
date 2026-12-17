'use strict';

class AuthController {
  constructor({ authService }) {
    this.authService = authService;
  }

  register = async (req, res) => {
    const session = await this.authService.register(req.validated.body);
    res.status(201).json({ data: session });
  };

  login = async (req, res) => {
    const session = await this.authService.login(req.validated.body);
    res.json({ data: session });
  };

  me = async (req, res) => {
    const user = await this.authService.getProfile(req.user.id);
    res.json({ data: user });
  };
}

module.exports = { AuthController };
