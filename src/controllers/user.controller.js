'use strict';

class UserController {
  constructor({ userService }) {
    this.userService = userService;
  }

  list = async (req, res) => {
    const { items, meta } = await this.userService.list(req.validated.query);
    res.json({ data: items, meta });
  };

  changeRole = async (req, res) => {
    const user = await this.userService.changeRole(
      req.validated.params.id,
      req.validated.body.role,
      req.user.id,
    );
    res.json({ data: user });
  };
}

module.exports = { UserController };
