export interface PropertyDef {
  key: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'select' | 'multiselect' | 'textarea';
  options?: string[];
  default?: unknown;
  required?: boolean;
  min?: number;
  max?: number;
  help?: string;
}

export interface ComponentDefSeed {
  key: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  defaultConfig?: Record<string, unknown>;
  propertySchema: PropertyDef[];
  supportedConnections?: string[];
  inputHandles?: Array<{ id: string; label: string }>;
  outputHandles?: Array<{ id: string; label: string }>;
}

const p = (
  key: string,
  label: string,
  type: PropertyDef['type'],
  extra: Partial<PropertyDef> = {},
): PropertyDef => ({ key, label, type, ...extra });

const IN = [{ id: 'in', label: 'Input' }];
const OUT = [{ id: 'out', label: 'Output' }];

/** Default architecture component library seeded into the database. */
export const DEFAULT_COMPONENTS: ComponentDefSeed[] = [
  // ── Client and Entry Points ───────────────────────────────────────────────
  {
    key: 'web-client', name: 'Web Client', category: 'client', icon: 'Monitor',
    description: 'Browser-based web application that sends requests to the backend.',
    propertySchema: [p('framework', 'Framework', 'string', { default: 'React' }), p('caching', 'Browser caching', 'boolean', { default: true })],
    supportedConnections: ['HTTP_API'],
  },
  {
    key: 'mobile-client', name: 'Mobile Client', category: 'client', icon: 'Smartphone',
    description: 'iOS or Android application that talks to backend APIs.',
    propertySchema: [p('platform', 'Platform', 'select', { options: ['iOS', 'Android', 'Cross-platform'], default: 'Cross-platform' }), p('offlineSupport', 'Offline support', 'boolean', { default: false })],
    supportedConnections: ['HTTP_API'],
  },
  {
    key: 'browser', name: 'Browser', category: 'client', icon: 'Globe',
    description: 'End-user browser session that loads static assets and calls APIs.',
    propertySchema: [p('protocol', 'Protocol', 'select', { options: ['HTTPS', 'HTTP'], default: 'HTTPS' })],
    supportedConnections: ['HTTP_API'],
  },
  {
    key: 'api-client', name: 'API Client', category: 'client', icon: 'Terminal',
    description: 'Third-party or service client that calls public APIs.',
    propertySchema: [p('authMethod', 'Authentication method', 'select', { options: ['API key', 'OAuth', 'None'], default: 'API key' })],
    supportedConnections: ['HTTP_API'],
  },

  // ── Networking ────────────────────────────────────────────────────────────
  {
    key: 'dns', name: 'DNS', category: 'networking', icon: 'Network',
    description: 'Resolves domain names to service endpoints and supports traffic steering.',
    propertySchema: [p('routingPolicy', 'Routing policy', 'select', { options: ['simple', 'latency', 'geo', 'failover'], default: 'latency' }), p('ttlSeconds', 'TTL (seconds)', 'number', { default: 60, min: 0, max: 86400 })],
    supportedConnections: ['HTTP_API', 'INTERNAL_SERVICE'],
  },
  {
    key: 'cdn', name: 'CDN', category: 'networking', icon: 'Cloud',
    description: 'Edge network that caches static and media content close to users.',
    propertySchema: [p('cacheTtlMinutes', 'Cache TTL (minutes)', 'number', { default: 60, min: 0 }), p('staticAssets', 'Serve static assets', 'boolean', { default: true })],
    supportedConnections: ['HTTP_API'],
  },
  {
    key: 'load-balancer', name: 'Load Balancer', category: 'networking', icon: 'Scale',
    description: 'Distributes incoming traffic across multiple backend instances.',
    propertySchema: [
      p('algorithm', 'Algorithm', 'select', { options: ['round-robin', 'least-connections', 'ip-hash'], default: 'round-robin' }),
      p('instances', 'Number of instances', 'number', { default: 2, min: 1, max: 100 }),
      p('healthCheck', 'Health check enabled', 'boolean', { default: true }),
      p('sessionPersistence', 'Session persistence', 'boolean', { default: false }),
    ],
    defaultConfig: { algorithm: 'round-robin', instances: 2, healthCheck: true, sessionPersistence: false },
    supportedConnections: ['HTTP_API', 'INTERNAL_SERVICE'],
  },
  {
    key: 'reverse-proxy', name: 'Reverse Proxy', category: 'networking', icon: 'ArrowLeftRight',
    description: 'Fronts backend services, terminates TLS and forwards requests.',
    propertySchema: [p('tlsTermination', 'TLS termination', 'boolean', { default: true }), p('caching', 'Response caching', 'boolean', { default: false })],
    supportedConnections: ['HTTP_API', 'INTERNAL_SERVICE'],
  },
  {
    key: 'api-gateway', name: 'API Gateway', category: 'networking', icon: 'DoorOpen',
    description: 'Single entry point for APIs: authentication, rate limiting and routing.',
    propertySchema: [
      p('authentication', 'Authentication', 'boolean', { default: true }),
      p('rateLimiting', 'Rate limiting', 'boolean', { default: false }),
      p('routing', 'Routing configuration', 'string', { default: '/api/*' }),
      p('requestTimeoutMs', 'Request timeout (ms)', 'number', { default: 30000, min: 100, max: 600000 }),
    ],
    defaultConfig: { authentication: true, rateLimiting: false, routing: '/api/*', requestTimeoutMs: 30000 },
    supportedConnections: ['HTTP_API', 'INTERNAL_SERVICE'],
  },
  {
    key: 'firewall', name: 'Firewall', category: 'networking', icon: 'Shield',
    description: 'Network security layer that filters traffic before it reaches services.',
    propertySchema: [p('wafEnabled', 'Web application firewall', 'boolean', { default: true }), p('rateLimit', 'Requests per minute limit', 'number', { default: 1000, min: 0 })],
    supportedConnections: ['HTTP_API', 'INTERNAL_SERVICE'],
  },

  // ── Application Layer ─────────────────────────────────────────────────────
  {
    key: 'application-server', name: 'Application Server', category: 'application', icon: 'Server',
    description: 'Stateless service process that executes business logic.',
    propertySchema: [
      p('runtime', 'Runtime', 'select', { options: ['Node.js', 'Java', 'Go', 'Python'], default: 'Node.js' }),
      p('instances', 'Instances', 'number', { default: 1, min: 1, max: 200 }),
      p('autoscaling', 'Autoscaling', 'boolean', { default: false }),
    ],
    defaultConfig: { runtime: 'Node.js', instances: 1, autoscaling: false },
    supportedConnections: ['HTTP_API', 'DATABASE', 'CACHE', 'MESSAGE_EVENT', 'FILE_STORAGE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'microservice', name: 'Microservice', category: 'application', icon: 'Boxes',
    description: 'Independently deployable service focused on one business capability.',
    propertySchema: [
      p('serviceName', 'Service name', 'string', { default: 'service' }),
      p('replicas', 'Replicas', 'number', { default: 1, min: 1, max: 200 }),
      p('stateless', 'Stateless', 'boolean', { default: true }),
    ],
    defaultConfig: { serviceName: 'service', replicas: 1, stateless: true },
    supportedConnections: ['HTTP_API', 'DATABASE', 'CACHE', 'MESSAGE_EVENT', 'FILE_STORAGE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'auth-service', name: 'Authentication Service', category: 'application', icon: 'KeyRound',
    description: 'Central identity service issuing and validating access tokens.',
    propertySchema: [p('tokenExpiryMinutes', 'Token expiry (minutes)', 'number', { default: 15, min: 1, max: 1440 }), p('mfaEnabled', 'Multi-factor authentication', 'boolean', { default: false })],
    supportedConnections: ['HTTP_API', 'DATABASE', 'CACHE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'background-worker', name: 'Background Worker', category: 'application', icon: 'Cpu',
    description: 'Asynchronous worker that consumes jobs from a queue.',
    propertySchema: [p('concurrency', 'Concurrency', 'number', { default: 5, min: 1, max: 500 }), p('retryPolicy', 'Retry policy', 'select', { options: ['none', 'linear', 'exponential'], default: 'exponential' })],
    supportedConnections: ['DATABASE', 'CACHE', 'MESSAGE_EVENT', 'FILE_STORAGE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'serverless-function', name: 'Serverless Function', category: 'application', icon: 'Zap',
    description: 'Event-driven function managed by the cloud provider.',
    propertySchema: [p('runtime', 'Runtime', 'string', { default: 'Node.js' }), p('memoryMb', 'Memory (MB)', 'number', { default: 512, min: 128, max: 10240 })],
    supportedConnections: ['HTTP_API', 'DATABASE', 'CACHE', 'MESSAGE_EVENT', 'FILE_STORAGE', 'INTERNAL_SERVICE'],
  },

  // ── Database ──────────────────────────────────────────────────────────────
  {
    key: 'sql-database', name: 'SQL Database', category: 'database', icon: 'Database',
    description: 'Relational database for structured, transactional data.',
    propertySchema: [
      p('databaseType', 'Database type', 'select', { options: ['PostgreSQL', 'MySQL', 'SQL Server'], default: 'PostgreSQL' }),
      p('replication', 'Replication enabled', 'boolean', { default: false }),
      p('sharding', 'Sharding enabled', 'boolean', { default: false }),
      p('backup', 'Automated backups', 'boolean', { default: false }),
    ],
    defaultConfig: { databaseType: 'PostgreSQL', replication: false, sharding: false, backup: false },
    supportedConnections: ['DATABASE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'postgresql', name: 'PostgreSQL', category: 'database', icon: 'Database',
    description: 'Relational database with strong ACID guarantees.',
    propertySchema: [
      p('readWriteSplitting', 'Read/write splitting', 'boolean', { default: false }),
      p('replication', 'Replication enabled', 'boolean', { default: false }),
      p('sharding', 'Sharding enabled', 'boolean', { default: false }),
      p('backup', 'Automated backups', 'boolean', { default: false }),
    ],
    defaultConfig: { readWriteSplitting: false, replication: false, sharding: false, backup: false },
    supportedConnections: ['DATABASE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'mysql', name: 'MySQL', category: 'database', icon: 'Database',
    description: 'Popular relational database for transactional workloads.',
    propertySchema: [
      p('readWriteSplitting', 'Read/write splitting', 'boolean', { default: false }),
      p('replication', 'Replication enabled', 'boolean', { default: false }),
      p('sharding', 'Sharding enabled', 'boolean', { default: false }),
      p('backup', 'Automated backups', 'boolean', { default: false }),
    ],
    defaultConfig: { readWriteSplitting: false, replication: false, sharding: false, backup: false },
    supportedConnections: ['DATABASE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'mongodb', name: 'MongoDB', category: 'database', icon: 'Database',
    description: 'Document database for flexible schemas and high write throughput.',
    propertySchema: [
      p('replication', 'Replication enabled', 'boolean', { default: false }),
      p('sharding', 'Sharding enabled', 'boolean', { default: false }),
      p('backup', 'Automated backups', 'boolean', { default: false }),
    ],
    defaultConfig: { replication: false, sharding: false, backup: false },
    supportedConnections: ['DATABASE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'redis', name: 'Redis', category: 'database', icon: 'Zap',
    description: 'In-memory key-value store used for caching and fast lookups.',
    propertySchema: [
      p('cacheType', 'Cache type', 'select', { options: ['Redis', 'In-memory'], default: 'Redis' }),
      p('ttlSeconds', 'Default TTL (seconds)', 'number', { default: 300, min: 0, max: 86400 }),
      p('evictionPolicy', 'Eviction policy', 'select', { options: ['lru', 'lfu', 'ttl', 'noeviction'], default: 'lru' }),
      p('replication', 'Replication enabled', 'boolean', { default: false }),
    ],
    defaultConfig: { cacheType: 'Redis', ttlSeconds: 300, evictionPolicy: 'lru', replication: false },
    supportedConnections: ['CACHE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'cassandra', name: 'Cassandra', category: 'database', icon: 'Database',
    description: 'Wide-column distributed database for large write-heavy datasets.',
    propertySchema: [
      p('replication', 'Replication enabled', 'boolean', { default: true }),
      p('sharding', 'Partitioning enabled', 'boolean', { default: true }),
      p('consistencyLevel', 'Consistency level', 'select', { options: ['ONE', 'QUORUM', 'ALL'], default: 'QUORUM' }),
    ],
    defaultConfig: { replication: true, sharding: true, consistencyLevel: 'QUORUM' },
    supportedConnections: ['DATABASE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'read-replica', name: 'Read Replica', category: 'database', icon: 'Copy',
    description: 'Secondary database copy that serves read traffic.',
    propertySchema: [p('readOnly', 'Read only', 'boolean', { default: true }), p('maxLagSeconds', 'Max replication lag (seconds)', 'number', { default: 5, min: 0 })],
    supportedConnections: ['DATABASE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'db-sharding', name: 'Database Sharding', category: 'database', icon: 'GitBranch',
    description: 'Horizontal partitioning of data across multiple shards.',
    propertySchema: [p('shardKey', 'Shard key', 'string', { default: 'user_id' }), p('shardCount', 'Shard count', 'number', { default: 4, min: 2, max: 1024 })],
    supportedConnections: ['DATABASE', 'INTERNAL_SERVICE'],
  },

  // ── Messaging ─────────────────────────────────────────────────────────────
  {
    key: 'kafka', name: 'Kafka', category: 'messaging', icon: 'Radio',
    description: 'Distributed event streaming platform for high-throughput pipelines.',
    propertySchema: [
      p('queueType', 'Queue type', 'select', { options: ['Kafka', 'Managed Kafka'], default: 'Kafka' }),
      p('retryPolicy', 'Retry policy', 'select', { options: ['none', 'linear', 'exponential'], default: 'exponential' }),
      p('retentionHours', 'Retention (hours)', 'number', { default: 168, min: 1 }),
      p('dlqEnabled', 'Dead-letter queue', 'boolean', { default: true }),
    ],
    defaultConfig: { queueType: 'Kafka', retryPolicy: 'exponential', retentionHours: 168, dlqEnabled: true },
    supportedConnections: ['MESSAGE_EVENT', 'INTERNAL_SERVICE'],
  },
  {
    key: 'rabbitmq', name: 'RabbitMQ', category: 'messaging', icon: 'MessageSquare',
    description: 'Message broker for task queues and request/reply messaging.',
    propertySchema: [
      p('queueType', 'Queue type', 'select', { options: ['Classic', 'Quorum'], default: 'Quorum' }),
      p('retryPolicy', 'Retry policy', 'select', { options: ['none', 'linear', 'exponential'], default: 'linear' }),
      p('retentionHours', 'Retention (hours)', 'number', { default: 24, min: 1 }),
      p('dlqEnabled', 'Dead-letter queue', 'boolean', { default: true }),
    ],
    defaultConfig: { queueType: 'Quorum', retryPolicy: 'linear', retentionHours: 24, dlqEnabled: true },
    supportedConnections: ['MESSAGE_EVENT', 'INTERNAL_SERVICE'],
  },
  {
    key: 'message-queue', name: 'Message Queue', category: 'messaging', icon: 'Inbox',
    description: 'Asynchronous queue decoupling producers from consumers.',
    propertySchema: [
      p('retryPolicy', 'Retry policy', 'select', { options: ['none', 'linear', 'exponential'], default: 'exponential' }),
      p('retentionHours', 'Message retention (hours)', 'number', { default: 24, min: 1 }),
      p('dlqEnabled', 'Dead-letter queue', 'boolean', { default: true }),
    ],
    defaultConfig: { retryPolicy: 'exponential', retentionHours: 24, dlqEnabled: true },
    supportedConnections: ['MESSAGE_EVENT', 'INTERNAL_SERVICE'],
  },
  {
    key: 'event-bus', name: 'Event Bus', category: 'messaging', icon: 'Send',
    description: 'Pub/sub backbone distributing domain events to many consumers.',
    propertySchema: [p('topicCount', 'Topic count', 'number', { default: 10, min: 1 }), p('dlqEnabled', 'Dead-letter queue', 'boolean', { default: true })],
    supportedConnections: ['MESSAGE_EVENT', 'INTERNAL_SERVICE'],
  },

  // ── Storage ───────────────────────────────────────────────────────────────
  {
    key: 'object-storage', name: 'Object Storage', category: 'storage', icon: 'CloudUpload',
    description: 'Durable blob storage for media, backups and static files.',
    propertySchema: [p('storageClass', 'Storage class', 'select', { options: ['Standard', 'Infrequent Access', 'Archive'], default: 'Standard' }), p('versioning', 'Versioning', 'boolean', { default: false })],
    supportedConnections: ['FILE_STORAGE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'file-storage', name: 'File Storage', category: 'storage', icon: 'FolderOpen',
    description: 'Shared file system mounted by application instances.',
    propertySchema: [p('filesystem', 'File system', 'select', { options: ['NFS', 'EFS', 'SMB'], default: 'NFS' }), p('backup', 'Backups enabled', 'boolean', { default: false })],
    supportedConnections: ['FILE_STORAGE', 'INTERNAL_SERVICE'],
  },
  {
    key: 'distributed-storage', name: 'Distributed Storage', category: 'storage', icon: 'DatabaseBackup',
    description: 'Clustered storage that replicates data across many nodes.',
    propertySchema: [
      p('replication', 'Replication enabled', 'boolean', { default: true }),
      p('replicationFactor', 'Replication factor', 'number', { default: 3, min: 1, max: 12 }),
      p('consistentHashing', 'Consistent hashing', 'boolean', { default: true }),
    ],
    defaultConfig: { replication: true, replicationFactor: 3, consistentHashing: true },
    supportedConnections: ['FILE_STORAGE', 'INTERNAL_SERVICE'],
  },

  // ── Monitoring and Reliability ────────────────────────────────────────────
  {
    key: 'logging-service', name: 'Logging Service', category: 'monitoring', icon: 'ScrollText',
    description: 'Centralised log aggregation and search.',
    propertySchema: [p('retentionDays', 'Retention (days)', 'number', { default: 30, min: 1 }), p('structuredLogs', 'Structured logs', 'boolean', { default: true })],
    supportedConnections: ['INTERNAL_SERVICE', 'MESSAGE_EVENT'],
  },
  {
    key: 'monitoring-service', name: 'Monitoring Service', category: 'monitoring', icon: 'Activity',
    description: 'Health checks, dashboards and distributed tracing.',
    propertySchema: [p('alerting', 'Alerting enabled', 'boolean', { default: true }), p('tracing', 'Distributed tracing', 'boolean', { default: false })],
    supportedConnections: ['INTERNAL_SERVICE', 'MESSAGE_EVENT'],
  },
  {
    key: 'metrics-collector', name: 'Metrics Collector', category: 'monitoring', icon: 'Gauge',
    description: 'Collects time-series metrics from services.',
    propertySchema: [p('scrapeIntervalSeconds', 'Scrape interval (seconds)', 'number', { default: 15, min: 1 })],
    supportedConnections: ['INTERNAL_SERVICE', 'MESSAGE_EVENT'],
  },
  {
    key: 'alerting-service', name: 'Alerting Service', category: 'monitoring', icon: 'Bell',
    description: 'Routes alerts to on-call engineers when thresholds are breached.',
    propertySchema: [p('channel', 'Notification channel', 'select', { options: ['Email', 'Slack', 'PagerDuty'], default: 'Slack' }), p('severityThreshold', 'Severity threshold', 'select', { options: ['warning', 'critical'], default: 'critical' })],
    supportedConnections: ['INTERNAL_SERVICE', 'MESSAGE_EVENT'],
  },
  {
    key: 'backup-service', name: 'Backup Service', category: 'monitoring', icon: 'HardDriveDownload',
    description: 'Scheduled backups and point-in-time recovery.',
    propertySchema: [p('schedule', 'Schedule', 'select', { options: ['hourly', 'daily', 'weekly'], default: 'daily' }), p('retentionDays', 'Retention (days)', 'number', { default: 30, min: 1 })],
    supportedConnections: ['FILE_STORAGE', 'INTERNAL_SERVICE'],
  },

  // ── Infrastructure ────────────────────────────────────────────────────────
  {
    key: 'docker-container', name: 'Docker Container', category: 'infrastructure', icon: 'Container',
    description: 'Containerised runtime unit for a service.',
    propertySchema: [p('image', 'Image', 'string', { default: 'app:latest' }), p('cpuLimit', 'CPU limit (cores)', 'number', { default: 1, min: 0.1 })],
    supportedConnections: ['INTERNAL_SERVICE', 'HTTP_API'],
  },
  {
    key: 'kubernetes-cluster', name: 'Kubernetes Cluster', category: 'infrastructure', icon: 'Boxes',
    description: 'Container orchestration platform managing scaling and rollout.',
    propertySchema: [p('nodeCount', 'Node count', 'number', { default: 3, min: 1 }), p('autoscaling', 'Cluster autoscaling', 'boolean', { default: true }), p('multiZone', 'Multi-zone deployment', 'boolean', { default: false })],
    supportedConnections: ['INTERNAL_SERVICE', 'HTTP_API'],
  },
  {
    key: 'cloud-server', name: 'Cloud Server', category: 'infrastructure', icon: 'Server',
    description: 'Managed compute instance in the cloud.',
    propertySchema: [p('region', 'Region', 'string', { default: 'us-east-1' }), p('multiAz', 'Multi-AZ', 'boolean', { default: false })],
    supportedConnections: ['INTERNAL_SERVICE', 'HTTP_API'],
  },
  {
    key: 'virtual-machine', name: 'Virtual Machine', category: 'infrastructure', icon: 'Box',
    description: 'Virtualised compute instance.',
    propertySchema: [p('vcpu', 'vCPU', 'number', { default: 2, min: 1 }), p('memoryGb', 'Memory (GB)', 'number', { default: 4, min: 1 })],
    supportedConnections: ['INTERNAL_SERVICE', 'HTTP_API'],
  },
];
