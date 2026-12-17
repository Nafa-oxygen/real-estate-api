'use strict';

/**
 * Presentation layer: translates HTTP <-> service calls. Controllers contain no
 * business logic; they read validated input, call the service and shape the
 * JSON response ({ data } or { data, meta }).
 */
class CrudController {
  constructor(service, basePath) {
    this.service = service;
    this.basePath = basePath;
  }

  list = async (req, res) => {
    const { items, meta } = await this.service.list(req.validated.query);
    res.json({ data: items, meta });
  };

  getById = async (req, res) => {
    const entity = await this.service.getById(req.validated.params.id);
    res.json({ data: entity });
  };

  create = async (req, res) => {
    const created = await this.service.create(req.validated.body, req.user);
    res.status(201).location(`${this.basePath}/${created.id}`).json({ data: created });
  };

  update = async (req, res) => {
    const updated = await this.service.update(req.validated.params.id, req.validated.body);
    res.json({ data: updated });
  };

  remove = async (req, res) => {
    await this.service.delete(req.validated.params.id);
    res.status(204).end();
  };
}

module.exports = { CrudController };
