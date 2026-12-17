'use strict';

const { CrudController } = require('./crud.controller');

class AgentController extends CrudController {
  constructor({ agentService }) {
    super(agentService, '/api/v1/agents');
  }

  listClients = async (req, res) => {
    const { items, meta } = await this.service.listClients(req.validated.params.id, req.validated.query);
    res.json({ data: items, meta });
  };

  assignClient = async (req, res) => {
    const { id, clientId } = req.validated.params;
    const client = await this.service.assignClient(id, clientId);
    res.status(201).json({ data: { agentId: id, clientId, client } });
  };

  unassignClient = async (req, res) => {
    const { id, clientId } = req.validated.params;
    await this.service.unassignClient(id, clientId);
    res.status(204).end();
  };
}

module.exports = { AgentController };
