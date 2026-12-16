/**
 * AETHER — System Design Round frontend tests (pure logic, no DOM/browser).
 *
 * Covers the client-side helpers the editor relies on: connection validation,
 * flow conversion (starter diagram loading + saving), lock flags and stats.
 * Server-side scoring stays authoritative and is covered by backend tests.
 *
 * Run with:  npm run test:system-design
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Edge, Node } from '@xyflow/react';
import { connectionError, defaultConnectionType, supportedConnectionsFor } from './connectionTypes';
import type { SdComponentDef, SdDiagram } from './types';
import {
  describeStats,
  fromFlow,
  makeFlowEdge,
  makeFlowNode,
  newId,
  toFlowDiagram,
  toFlowNodes,
} from './components/diagramUtils';

function def(partial: Partial<SdComponentDef> & { key: string; name: string; category: string }): SdComponentDef {
  return {
    description: '',
    categoryLabel: partial.category,
    icon: 'Box',
    defaultConfig: {},
    propertySchema: [],
    inputHandles: [{ id: 'in', label: 'Input' }],
    outputHandles: [{ id: 'out', label: 'Output' }],
    supportedConnections: [],
    ...partial,
  };
}

const webClient = def({ key: 'web-client', name: 'Web Client', category: 'client', supportedConnections: ['HTTP_API'] });
const loadBalancer = def({ key: 'load-balancer', name: 'Load Balancer', category: 'networking', supportedConnections: ['HTTP_API', 'INTERNAL_SERVICE'] });
const appServer = def({ key: 'application-server', name: 'Application Server', category: 'application' });
const postgres = def({ key: 'postgresql', name: 'PostgreSQL', category: 'database', supportedConnections: ['DATABASE', 'INTERNAL_SERVICE'] });
const redis = def({ key: 'redis', name: 'Redis', category: 'database', supportedConnections: ['CACHE', 'INTERNAL_SERVICE'] });

test('connection validation rejects unknown protocols, unsupported sources and wrong targets', () => {
  assert.equal(connectionError('HTTP_API', webClient, loadBalancer), null);
  assert.match(connectionError('FTP', webClient, loadBalancer) || '', /Unknown connection type/);
  assert.match(connectionError('DATABASE', webClient, postgres) || '', /Web Client cannot use Database connections/);
  assert.match(connectionError('HTTP_API', webClient, postgres) || '', /cannot target PostgreSQL/);
  assert.match(connectionError('HTTP_API', undefined, loadBalancer) || '', /Source component is not defined/);
  assert.equal(connectionError('DATABASE', appServer, postgres), null);
  assert.equal(connectionError('CACHE', appServer, redis), null);
});

test('supported connections fall back to category defaults when a definition lists none', () => {
  assert.deepEqual(supportedConnectionsFor(appServer), ['HTTP_API', 'DATABASE', 'CACHE', 'MESSAGE_EVENT', 'FILE_STORAGE', 'INTERNAL_SERVICE']);
  assert.deepEqual(supportedConnectionsFor(webClient), ['HTTP_API']);
});

test('default connection type picks the first valid type between two components', () => {
  assert.equal(defaultConnectionType(webClient, loadBalancer), 'HTTP_API');
  assert.equal(defaultConnectionType(appServer, postgres), 'DATABASE');
  // Redis is in the database category, so the ordered default picks DATABASE.
  assert.equal(defaultConnectionType(appServer, redis), 'DATABASE');
  assert.equal(defaultConnectionType(webClient, appServer), 'HTTP_API');
  // A database cannot open an HTTP connection to an application server.
  assert.equal(defaultConnectionType(postgres, webClient), null);
});

test('starter diagrams convert to flow nodes/edges and keep lock flags', () => {
  const defs = new Map([webClient, loadBalancer, postgres].map(d => [d.key, d]));
  const starter: SdDiagram = {
    nodes: [
      { id: 'n-client', componentKey: 'web-client', label: '', position: { x: 40, y: 160 }, config: {}, locked: true },
      { id: 'n-lb', componentKey: 'load-balancer', label: 'Edge LB', position: { x: 260, y: 160 }, config: { algorithm: 'round-robin' } },
    ],
    edges: [
      { id: 'e1', source: 'n-client', target: 'n-lb', connectionType: 'HTTP_API', locked: true },
      { id: 'e2', source: 'n-lb', target: 'n-client', connectionType: 'HTTP_API' },
    ],
  };
  const flow = toFlowDiagram(starter, defs, ['n-lb'], ['e2']);
  assert.equal(flow.nodes.length, 2);
  assert.equal(flow.edges.length, 2);

  const clientNode = flow.nodes.find(n => n.id === 'n-client')!;
  assert.equal(clientNode.type, 'designNode');
  assert.equal((clientNode.data as any).label, 'Web Client', 'empty label falls back to component name');
  assert.equal((clientNode.data as any).locked, true);
  assert.equal(clientNode.draggable, false, 'locked nodes are not draggable');

  const lbNode = flow.nodes.find(n => n.id === 'n-lb')!;
  assert.equal((lbNode.data as any).label, 'Edge LB');
  assert.equal((lbNode.data as any).locked, true, 'id list locks a node');
  assert.equal((lbNode.data as any).config.algorithm, 'round-robin');

  const lockedEdge = flow.edges.find(e => e.id === 'e1')!;
  assert.equal((lockedEdge.data as any).locked, true);
  assert.equal(lockedEdge.deletable, false);
  assert.equal((lockedEdge.data as any).connectionType, 'HTTP_API');
  assert.ok(lockedEdge.markerEnd, 'edges keep their arrow marker');
  const unlockedEdge = flow.edges.find(e => e.id === 'e2')!;
  assert.equal((unlockedEdge.data as any).locked, true, 'id list locks an edge');

  const freeNode = flow.nodes.find(n => n.id === 'n-lb')!;
  assert.equal(freeNode.draggable, false);
});

test('flow nodes with an unknown component still render safely', () => {
  const flowNode = makeFlowNode(
    { id: 'n-x', componentKey: 'future-widget', label: '', position: { x: 0, y: 0 }, config: {} },
    new Map(),
  );
  assert.equal((flowNode.data as any).definition.name, 'future-widget');
  assert.equal((flowNode.data as any).label, 'future-widget');
  assert.equal(flowNode.draggable, true);
  assert.equal((flowNode.data as any).locked, false);
});

test('flow conversion round-trips locks and rounds positions', () => {
  const flowNode = makeFlowNode(
    { id: 'n-1', componentKey: 'web-client', label: 'Client', position: { x: 10.6, y: 20.2 }, config: { framework: 'React' }, locked: true },
    new Map([['web-client', webClient]]),
  );
  flowNode.position = { x: 12.4, y: -3.6 };
  const flowEdge = makeFlowEdge({ id: 'e-1', source: 'n-1', target: 'n-2', connectionType: 'HTTP_API', sourceHandle: 'out', targetHandle: 'in', label: 'API' });
  const saved = fromFlow([flowNode], [flowEdge]);
  assert.equal(saved.nodes[0].position.x, 12);
  assert.equal(saved.nodes[0].position.y, -4);
  assert.equal(saved.nodes[0].locked, true);
  assert.deepEqual(saved.nodes[0].config, { framework: 'React' });
  assert.equal(saved.edges[0].connectionType, 'HTTP_API');
  assert.equal(saved.edges[0].label, 'API');
  assert.equal(saved.edges[0].sourceHandle, 'out');
  assert.equal(saved.edges[0].targetHandle, 'in');
  assert.equal(saved.edges[0].locked, false);
});

test('unlocked flow items stay editable and undecorated edges omit optional fields', () => {
  const node: Node = makeFlowNode(
    { id: 'n-1', componentKey: 'web-client', label: 'Client', position: { x: 0, y: 0 }, config: {} },
    new Map([['web-client', webClient]]),
  );
  assert.equal(node.draggable, true);
  assert.equal(node.deletable, true);
  const edge: Edge = makeFlowEdge({ id: 'e-1', source: 'n-1', target: 'n-2', connectionType: 'INTERNAL_SERVICE' });
  const saved = fromFlow([node], [edge]).edges[0];
  assert.equal(saved.connectionType, 'INTERNAL_SERVICE');
  assert.equal('sourceHandle' in saved, false);
  assert.equal('targetHandle' in saved, false);
  assert.equal('label' in saved, false);
});

test('node stats count unconnected components and generated ids are unique', () => {
  const defs = new Map([webClient, loadBalancer, postgres].map(d => [d.key, d]));
  const flow = toFlowDiagram(
    {
      nodes: [
        { id: 'a', componentKey: 'web-client', label: '', position: { x: 0, y: 0 }, config: {} },
        { id: 'b', componentKey: 'load-balancer', label: '', position: { x: 0, y: 0 }, config: {} },
        { id: 'c', componentKey: 'postgresql', label: '', position: { x: 0, y: 0 }, config: {} },
      ],
      edges: [{ id: 'e1', source: 'a', target: 'b', connectionType: 'HTTP_API' }],
    },
    defs,
  );
  assert.deepEqual(describeStats(flow.nodes, flow.edges), { components: 3, connections: 1, unconnected: 1 });
  assert.equal(toFlowNodes(undefined, defs).length, 0);

  const ids = new Set([newId('n'), newId('n'), newId('e'), newId('e')]);
  assert.equal(ids.size, 4);
});
