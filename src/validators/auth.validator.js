'use strict';

const { Joi, email, personName, id, listQuery } = require('./common');
const { USER_ROLES } = require('../models/postgres');

// bcrypt only uses the first 72 bytes of a password, so longer ones are rejected.
const password = Joi.string()
  .min(8)
  .max(72)
  .pattern(/^(?=.*[A-Za-z])(?=.*\d).+$/)
  .messages({ 'string.pattern.base': 'password must contain at least one letter and one digit' });

const register = Joi.object({
  name: personName.required(),
  email: email.required(),
  password: password.required(),
});

const login = Joi.object({
  email: email.required(),
  password: Joi.string().max(72).required(),
});

const listUsers = listQuery(['name', 'email', 'createdAt'], {
  role: Joi.string().valid(...USER_ROLES),
});

const changeRole = Joi.object({
  role: Joi.string()
    .valid(...USER_ROLES)
    .required(),
});
const userIdParam = Joi.object({ id: id.required() });

module.exports = { register, login, listUsers, changeRole, userIdParam };
