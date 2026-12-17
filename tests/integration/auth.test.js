'use strict';

const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createTestContext } = require('../helpers/context');
const { createUser, bearer } = require('../helpers/factories');

describe('Auth and users API', () => {
  let ctx;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  afterAll(() => ctx.close());

  describe('POST /api/v1/auth/register', () => {
    test('creates a regular user, hashes the password and returns a JWT', async () => {
      const res = await request(ctx.app)
        .post('/api/v1/auth/register')
        .send({ name: 'Nafisa', email: 'Nafisa@Example.UZ', password: 'Secret123', role: 'admin' });

      expect(res.status).toBe(201);
      expect(res.body.data.user).toMatchObject({ name: 'Nafisa', email: 'nafisa@example.uz', role: 'user' });
      expect(res.body.data.user.passwordHash).toBeUndefined();
      expect(res.body.data.tokenType).toBe('Bearer');

      const [rows] = await ctx.sequelize.query('SELECT password_hash FROM users');
      expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
      expect(rows[0].password_hash).not.toContain('Secret123');
    });

    test('rejects duplicate emails with 409', async () => {
      const body = { name: 'Nafisa', email: 'n@example.uz', password: 'Secret123' };
      await request(ctx.app).post('/api/v1/auth/register').send(body);
      const res = await request(ctx.app).post('/api/v1/auth/register').send(body);
      expect(res.status).toBe(409);
    });

    test('validates the input', async () => {
      const res = await request(ctx.app)
        .post('/api/v1/auth/register')
        .send({ name: 'N', email: 'not-an-email', password: 'short' });
      expect(res.status).toBe(400);
      const fields = res.body.error.details.map((detail) => detail.field);
      expect(fields).toEqual(expect.arrayContaining(['name', 'email', 'password']));
    });

    test('requires a password with letters and digits', async () => {
      const res = await request(ctx.app)
        .post('/api/v1/auth/register')
        .send({ name: 'Nafisa', email: 'n@example.uz', password: 'onlyletters' });
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].message).toMatch(/letter and one digit/);
    });
  });

  describe('POST /api/v1/auth/login and GET /api/v1/auth/me', () => {
    test('logs in with valid credentials and reads the profile', async () => {
      await createUser(ctx, { email: 'user@example.uz', password: 'Secret123' });
      const login = await request(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'USER@example.uz', password: 'Secret123' });
      expect(login.status).toBe(200);
      const payload = jwt.decode(login.body.data.token);
      expect(payload).toMatchObject({ role: 'user', iss: 'real-estate-api' });

      const me = await request(ctx.app).get('/api/v1/auth/me').set(bearer(login.body.data.token));
      expect(me.status).toBe(200);
      expect(me.body.data.email).toBe('user@example.uz');
    });

    test('rejects wrong password and unknown email with the same 401 message', async () => {
      await createUser(ctx, { email: 'user@example.uz', password: 'Secret123' });
      const wrongPassword = await request(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'user@example.uz', password: 'Wrong1234' });
      const unknownEmail = await request(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@example.uz', password: 'Secret123' });
      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message);
    });

    test('GET /me requires a valid token', async () => {
      expect((await request(ctx.app).get('/api/v1/auth/me')).status).toBe(401);
      const res = await request(ctx.app).get('/api/v1/auth/me').set(bearer('garbage.token.value'));
      expect(res.status).toBe(401);
      expect(res.body.error.message).toBe('Invalid token');
    });

    test('GET /me returns 404 when the account no longer exists', async () => {
      const { token } = await createUser(ctx);
      await ctx.sequelize.query('DELETE FROM users');
      expect((await request(ctx.app).get('/api/v1/auth/me').set(bearer(token))).status).toBe(404);
    });
  });

  describe('User administration', () => {
    test('admins can list users and change roles', async () => {
      const admin = await createUser(ctx, { role: 'admin' });
      const user = await createUser(ctx, { role: 'user' });

      const list = await request(ctx.app).get('/api/v1/users?role=user&sort=email').set(bearer(admin.token));
      expect(list.status).toBe(200);
      expect(list.body.meta.total).toBe(1);
      expect(list.body.data[0].passwordHash).toBeUndefined();

      const search = await request(ctx.app)
        .get(`/api/v1/users?q=${user.user.email}`)
        .set(bearer(admin.token));
      expect(search.body.meta.total).toBe(1);

      const promote = await request(ctx.app)
        .patch(`/api/v1/users/${user.user.id}/role`)
        .set(bearer(admin.token))
        .send({ role: 'admin' });
      expect(promote.status).toBe(200);
      expect(promote.body.data.role).toBe('admin');
    });

    test('regular users cannot access user administration (403)', async () => {
      const user = await createUser(ctx, { role: 'user' });
      const res = await request(ctx.app).get('/api/v1/users').set(bearer(user.token));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    test('admins cannot demote themselves', async () => {
      const admin = await createUser(ctx, { role: 'admin' });
      const res = await request(ctx.app)
        .patch(`/api/v1/users/${admin.user.id}/role`)
        .set(bearer(admin.token))
        .send({ role: 'user' });
      expect(res.status).toBe(422);
    });
  });
});
