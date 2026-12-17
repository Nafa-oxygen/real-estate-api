'use strict';

const { CrudController } = require('./crud.controller');

class ViewingController extends CrudController {
  constructor({ viewingService }) {
    super(viewingService, '/api/v1/viewings');
  }

  changeStatus = async (req, res) => {
    const viewing = await this.service.changeStatus(req.validated.params.id, req.validated.body.status);
    res.json({ data: viewing });
  };

  addFeedback = async (req, res) => {
    const viewing = await this.service.addFeedback(req.validated.params.id, req.validated.body);
    res.json({ data: viewing });
  };
}

module.exports = { ViewingController };
