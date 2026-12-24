/**
 * Editable sample assessments for the AETHER DevOps Round.
 * Each sample is stored in the database through the admin services and can be
 * edited, duplicated, unpublished or deleted from the admin dashboard.
 */

export type DoSampleTest = {
  name: string;
  visibility: 'visible' | 'hidden';
  category: 'functional' | 'state' | 'regression' | 'security';
  marks: number;
  expected: string;
  checks?: any[];
  script?: { path: string; content: string };
  command?: string;
};

export type DoSampleTask = {
  title: string;
  taskType: 'command' | 'configuration' | 'troubleshooting' | 'automation' | 'deployment';
  category: string;
  scenario: string;
  instructions: string;
  objectives: string[];
  requiredTools: string[];
  expectedFinalState: string;
  hints: string[];
  marks: number;
  durationMinutes: number;
  initialFiles: Array<{ path: string; content: string }>;
  tests: DoSampleTest[];
};

export type DoSample = {
  title: string;
  description: string;
  category: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  technologies: string[];
  requiredSkills: string[];
  durationMinutes: number;
  totalMarks: number;
  environmentType: string;
  templateName: string;
  aiMode: string;
  scenario: string;
  task: DoSampleTask;
};

export const DEVOPS_TEMPLATE_DEFINITIONS: any[] = [
  {
    name: 'Linux Ubuntu Sandbox', environmentType: 'linux-sandbox', description: 'Isolated Linux-style workspace with a virtual shell and allowed developer tools.',
    runtimeImageOrSimulator: 'virtual-shell', operatingSystem: 'Linux (virtual shell)',
    installedTools: ['git', 'node', 'npm', 'bash', 'sh'],
    initialFiles: [{ path: 'README.md', content: '# Linux Sandbox\n\nUse `ls`, `mkdir`, `chmod`, `grep` and other Linux commands in the terminal.\n' }],
    startupConfiguration: { allowedCommands: ['git', 'node', 'npm', 'bash', 'sh'] },
  },
  {
    name: 'Git Practice Workspace', environmentType: 'git-workspace', description: 'Pre-initialized Git repository for branch, merge, and commit tasks.',
    runtimeImageOrSimulator: 'virtual-shell + git', operatingSystem: 'Linux (virtual shell)',
    installedTools: ['git', 'bash', 'sh'],
    initialFiles: [
      { path: 'README.md', content: '# Git Practice Repository\n\nA repository is initialized on branch `main`.\n' },
      { path: 'app.conf', content: 'APP_ENV=staging\nPORT=3000\n' },
    ],
    startupConfiguration: { allowedCommands: ['git', 'bash', 'sh'], initGit: true },
  },
  {
    name: 'Node.js Deployment Runtime', environmentType: 'node-runtime', description: 'Node.js application runtime with a local health endpoint.',
    runtimeImageOrSimulator: 'node-runtime', operatingSystem: 'Linux (virtual shell)',
    installedTools: ['node', 'npm', 'git', 'bash', 'sh'],
    initialFiles: [
      { path: 'package.json', content: JSON.stringify({ name: 'aether-devops-app', version: '1.0.0', private: true, scripts: { start: 'node app.js' } }, null, 2) },
      { path: 'app.js', content: "const http = require('http');\nconst port = Number(process.env.PORT || 3000);\nconst server = http.createServer((req, res) => {\n  if (req.url === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ status: 'ok' })); return; }\n  res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('Hello from AETHER DevOps app');\n});\nif (require.main === module) server.listen(port, '127.0.0.1', () => console.log(`app listening on ${port}`));\nmodule.exports = server;\n" },
    ],
    startupConfiguration: { allowedCommands: ['git', 'node', 'npm', 'bash', 'sh'] },
  },
  {
    name: 'Docker Practice Environment', environmentType: 'docker-simulator', description: 'Deterministic local Docker simulator (no host Docker socket).',
    runtimeImageOrSimulator: 'docker-simulator', operatingSystem: 'Linux (virtual shell)',
    installedTools: ['docker', 'node', 'npm', 'git', 'bash', 'sh'],
    initialFiles: [
      { path: 'package.json', content: JSON.stringify({ name: 'node-docker-app', version: '1.0.0', private: true, scripts: { start: 'node app.js' } }, null, 2) },
      { path: 'app.js', content: "const http = require('http');\nconst port = 3000;\nhttp.createServer((req, res) => { res.writeHead(200); res.end(req.url === '/health' ? '{\"status\":\"ok\"}' : 'Hello from container'); }).listen(port, '0.0.0.0', () => console.log('listening on ' + port));\n" },
    ],
    startupConfiguration: { allowedCommands: ['git', 'node', 'npm', 'bash', 'sh'] },
  },
  {
    name: 'Docker Compose Environment', environmentType: 'compose-simulator', description: 'Multi-service Compose simulator with local-only networking.',
    runtimeImageOrSimulator: 'compose-simulator', operatingSystem: 'Linux (virtual shell)',
    installedTools: ['docker', 'node', 'npm', 'git', 'bash', 'sh'],
    initialFiles: [
      { path: 'backend/package.json', content: JSON.stringify({ name: 'compose-backend', version: '1.0.0', scripts: { start: 'node app.js' } }, null, 2) },
      { path: 'backend/app.js', content: "const http = require('http');\nhttp.createServer((req, res) => { res.writeHead(200); res.end('backend ok'); }).listen(5000, '0.0.0.0');\n" },
      { path: 'frontend/package.json', content: JSON.stringify({ name: 'compose-frontend', version: '1.0.0', scripts: { start: 'node app.js' } }, null, 2) },
      { path: 'frontend/app.js', content: "const http = require('http');\nhttp.createServer((req, res) => { res.writeHead(200); res.end('frontend ok'); }).listen(3000, '0.0.0.0');\n" },
    ],
    startupConfiguration: { allowedCommands: ['git', 'node', 'npm', 'bash', 'sh'] },
  },
  {
    name: 'CI/CD Simulation Environment', environmentType: 'cicd-simulator', description: 'Local CI/CD workflow configuration workspace (no real secrets or repositories).',
    runtimeImageOrSimulator: 'cicd-simulator', operatingSystem: 'Linux (virtual shell)',
    installedTools: ['node', 'npm', 'git', 'bash', 'sh'],
    initialFiles: [
      { path: 'package.json', content: JSON.stringify({ name: 'ci-app', version: '1.0.0', scripts: { test: 'node tests/app.test.js', build: 'node scripts/build.js' } }, null, 2) },
      { path: 'app.js', content: "module.exports = { add: (a, b) => a + b };\n" },
      { path: 'tests/app.test.js', content: "const assert = require('assert');\nconst { add } = require('../app');\nassert.strictEqual(add(2, 3), 5);\nconsole.log('tests passed');\n" },
      { path: 'scripts/build.js', content: "console.log('build complete');\n" },
    ],
    startupConfiguration: { allowedCommands: ['git', 'node', 'npm', 'bash', 'sh'] },
  },
  {
    name: 'Kubernetes Simulator', environmentType: 'kubernetes-simulator', description: 'Deterministic local Kubernetes manifest simulator (no real cluster).',
    runtimeImageOrSimulator: 'kubernetes-simulator', operatingSystem: 'Linux (virtual shell)',
    installedTools: ['kubectl', 'git', 'node', 'bash', 'sh'],
    initialFiles: [{ path: 'manifests/README.md', content: '# Kubernetes Simulator\n\nApply manifests with `kubectl apply -f <file>` and inspect state with `kubectl get all`.\n' }],
    startupConfiguration: { allowedCommands: ['git', 'node', 'bash', 'sh'] },
  },
  {
    name: 'Networking Local Sandbox', environmentType: 'networking-local', description: 'Local networking workspace with loopback-only curl and Node.js tools.',
    runtimeImageOrSimulator: 'networking-local', operatingSystem: 'Linux (virtual shell)',
    installedTools: ['git', 'node', 'bash', 'sh'],
    initialFiles: [
      { path: 'app.js', content: "const http = require('http');\nhttp.createServer((req, res) => { res.writeHead(200); res.end('ok'); }).listen(3000, '127.0.0.1');\n" },
      { path: 'app.config.json', content: JSON.stringify({ host: '127.0.0.1', port: 5000 }, null, 2) },
    ],
    startupConfiguration: { allowedCommands: ['git', 'node', 'bash', 'sh'] },
  },
  {
    name: 'Shell Scripting Workspace', environmentType: 'shell-scripting', description: 'Workspace for shell scripting automation with bash and sh available.',
    runtimeImageOrSimulator: 'virtual-shell + bash', operatingSystem: 'Linux (virtual shell)',
    installedTools: ['bash', 'sh', 'node', 'git'],
    initialFiles: [{ path: 'data/app.conf', content: 'APP_ENV=production\n' }, { path: 'README.md', content: '# Shell Scripting Workspace\n' }],
    startupConfiguration: { allowedCommands: ['bash', 'sh', 'node', 'git'] },
  },
  {
    name: 'Deployment and Monitoring Workspace', environmentType: 'deployment-local', description: 'Local deployment workspace with Nginx-style proxy config, health checks and logs.',
    runtimeImageOrSimulator: 'deployment-local', operatingSystem: 'Linux (virtual shell)',
    installedTools: ['node', 'npm', 'git', 'bash', 'sh'],
    initialFiles: [
      { path: 'package.json', content: JSON.stringify({ name: 'deploy-app', version: '1.0.0', private: true, scripts: { start: 'node app.js' } }, null, 2) },
      { path: 'app.js', content: "const http = require('http');\nconst port = Number(process.env.PORT || 3000);\nhttp.createServer((req, res) => { if (req.url === '/health') { res.writeHead(200); res.end('{\"status\":\"ok\"}'); } else { res.writeHead(200); res.end('deploy app'); } }).listen(port, '127.0.0.1', () => console.log('listening on ' + port));\n" },
      { path: 'logs/app.log', content: '2026-01-01 INFO application started\n' },
    ],
    startupConfiguration: { allowedCommands: ['git', 'node', 'npm', 'bash', 'sh'] },
  },
];

const visibleCheck = (name: string, expected: string, checks: any[], marks = 25): DoSampleTest => ({ name, visibility: 'visible', category: 'state', expected, checks, marks });
const hiddenCheck = (name: string, expected: string, checks: any[], marks = 25, category: DoSampleTest['category'] = 'state'): DoSampleTest => ({ name, visibility: 'hidden', category, expected, checks, marks });

export const DEVOPS_SAMPLES: DoSample[] = [
  // ------------------------------ EASY ------------------------------
  {
    title: 'Linux File Permissions', category: 'linux', difficulty: 'Easy',
    description: 'Create a deployment directory and configuration file with the required permissions.',
    technologies: ['Linux', 'Bash'], requiredSkills: ['File management', 'Permissions'], durationMinutes: 20, totalMarks: 100,
    environmentType: 'linux-sandbox', templateName: 'Linux Ubuntu Sandbox', aiMode: 'concepts',
    scenario: 'A deployment configuration must be prepared with restricted permissions so only the owner can edit it.',
    task: {
      title: 'Prepare the deployment configuration', taskType: 'command', category: 'linux',
      scenario: 'You must create the directory `deployment` inside the workspace and a configuration file `deployment/config.env` inside it.',
      instructions: 'Create the directory `deployment`. Inside it create `deployment/config.env` containing the line `APP_ENV=production`. Set the directory permissions to 755 and the file permissions to 640. Set the owner to `candidate`.',
      objectives: ['Create the deployment directory', 'Create config.env with APP_ENV=production', 'Set directory mode 755 and file mode 640'],
      requiredTools: ['Linux commands (mkdir, touch/echo, chmod, chown)'], expectedFinalState: 'deployment/ exists with mode 755; deployment/config.env exists with APP_ENV=production, mode 640, owner candidate.',
      hints: ['Use `mkdir deployment` to create the directory.', 'Write the file with `echo "APP_ENV=production" > deployment/config.env`.', 'Use `chmod 640 deployment/config.env` and `chmod 755 deployment`.', 'Use `chown candidate deployment/config.env`.'],
      marks: 100, durationMinutes: 20, initialFiles: [],
      tests: [
        visibleCheck('deployment_dir_exists', 'The deployment directory exists', [{ type: 'path_exists', path: 'deployment', kind: 'dir' }], 25),
        visibleCheck('config_file_exists', 'The configuration file exists', [{ type: 'file_exists', path: 'deployment/config.env' }], 25),
        hiddenCheck('config_content', 'config.env contains APP_ENV=production', [{ type: 'file_contains', path: 'deployment/config.env', value: 'APP_ENV=production' }], 20),
        hiddenCheck('config_permissions', 'config.env has mode 640 owned by candidate', [{ type: 'file_permissions', path: 'deployment/config.env', mode: '640', owner: 'candidate' }], 15),
        hiddenCheck('dir_permissions', 'deployment directory has mode 755', [{ type: 'file_permissions', path: 'deployment', mode: '755' }], 15),
      ],
    },
  },
  {
    title: 'Basic Git Branch Management', category: 'git', difficulty: 'Easy',
    description: 'Create a feature branch, update a configuration file, commit the change, and merge it into main.',
    technologies: ['Git', 'Bash'], requiredSkills: ['Git branches', 'Merging'], durationMinutes: 20, totalMarks: 100,
    environmentType: 'git-workspace', templateName: 'Git Practice Workspace', aiMode: 'concepts',
    scenario: 'The repository on branch `main` holds application configuration. A configuration change must be delivered through a feature branch.',
    task: {
      title: 'Merge a configuration change through a feature branch', taskType: 'command', category: 'git',
      scenario: 'Create a branch `feature/config`, change `PORT` in `app.conf` from 3000 to 8080, commit with a meaningful message, and merge the branch into `main`.',
      instructions: 'Create and switch to branch `feature/config`. Update `app.conf` so it contains `PORT=8080` (keep `APP_ENV=staging`). Commit the change with a message containing `config` (for example `Update application port config`). Switch back to `main` and merge `feature/config` into `main`.',
      objectives: ['Create feature/config branch', 'Commit app.conf change with PORT=8080', 'Merge feature/config into main'],
      requiredTools: ['git'], expectedFinalState: 'Branch feature/config exists and is merged into main; main contains a commit updating app.conf with PORT=8080.',
      hints: ['Use `git switch -c feature/config`.', 'Edit app.conf with `echo` or the file editor.', 'Commit with `git commit -m "Update app port config"`.', 'Use `git switch main` then `git merge feature/config`.'],
      marks: 100, durationMinutes: 20, initialFiles: [],
      tests: [
        visibleCheck('feature_branch_exists', 'Feature branch exists', [{ type: 'git_branch_exists', branch: 'feature/config' }], 25),
        visibleCheck('config_commit_exists', 'A config commit exists', [{ type: 'git_commit', messageContains: 'config' }], 25),
        hiddenCheck('branch_merged', 'feature/config is merged into main', [{ type: 'git_merged', branch: 'feature/config', into: 'main' }], 20),
        hiddenCheck('main_has_change', 'main contains the updated port', [{ type: 'git_file_committed', path: 'app.conf', branch: 'main' }, { type: 'file_contains', path: 'app.conf', value: 'PORT=8080' }], 20),
        hiddenCheck('on_main_branch', 'The repository ends on main', [{ type: 'git_branch', branch: 'main' }], 10),
      ],
    },
  },
  {
    title: 'Shell Script for File Backup', category: 'shell-scripting', difficulty: 'Easy',
    description: 'Write a shell script that copies a source directory into a backup directory.',
    technologies: ['Bash', 'Linux'], requiredSkills: ['Shell scripting', 'File processing'], durationMinutes: 25, totalMarks: 100,
    environmentType: 'shell-scripting', templateName: 'Shell Scripting Workspace', aiMode: 'concepts',
    scenario: 'Operators need a repeatable script to back up configuration files before a deployment.',
    task: {
      title: 'Create backup.sh', taskType: 'automation', category: 'shell-scripting',
      scenario: 'Write `backup.sh` that takes two arguments: a source directory and a destination directory.',
      instructions: 'Create `backup.sh` that accepts `<source_dir> <destination_dir>`. It must create the destination directory if missing, copy all files from the source directory into it, print `backup complete`, and exit with 0. If fewer than two arguments are supplied, it must print an error and exit non-zero. Make the script executable (mode 755).',
      objectives: ['Accept source and destination arguments', 'Copy files into the destination directory', 'Print backup complete and return proper exit codes'],
      requiredTools: ['bash'], expectedFinalState: 'backup.sh exists, is executable, copies files, handles missing arguments, and prints backup complete.',
      hints: ['Start the script with `#!/usr/bin/env bash`.', 'Use `set -euo pipefail` for error handling.', 'Use `cp -r "$1"/. "$2"/` after `mkdir -p "$2"`.'],
      marks: 100, durationMinutes: 25, initialFiles: [],
      tests: [
        visibleCheck('script_exists', 'backup.sh exists', [{ type: 'file_exists', path: 'backup.sh' }], 20),
        hiddenCheck('script_permissions', 'backup.sh is executable', [{ type: 'file_permissions', path: 'backup.sh', mode: '755' }], 15),
        hiddenCheck('script_success', 'Script copies files and prints backup complete', [{ type: 'command', command: 'bash backup.sh data backup', expectedExitCode: 0, stdoutContains: 'backup complete' }, { type: 'path_exists', path: 'backup/app.conf', kind: 'file' }], 35),
        hiddenCheck('script_missing_args', 'Script fails without arguments', [{ type: 'command', command: 'bash backup.sh', expectedExitCode: -1 }], 15),
        hiddenCheck('script_valid_syntax', 'Script has valid bash syntax', [{ type: 'command', command: 'bash -n backup.sh', expectedExitCode: 0 }], 15),
      ],
    },
  },
  {
    title: 'Linux Process Monitoring', category: 'linux', difficulty: 'Easy',
    description: 'Inspect running processes and record the application process in a monitoring report.',
    technologies: ['Linux', 'Bash'], requiredSkills: ['Process management', 'Text processing'], durationMinutes: 15, totalMarks: 100,
    environmentType: 'linux-sandbox', templateName: 'Linux Ubuntu Sandbox', aiMode: 'concepts',
    scenario: 'A monitoring check must confirm that the application process is running.',
    task: {
      title: 'Record the running application process', taskType: 'command', category: 'linux',
      scenario: 'Use process inspection commands to find the application process and record it in a monitoring report.',
      instructions: 'Create the directory `monitoring`. Write a file `monitoring/process-report.txt` that contains the line `node app.js` (obtained from process inspection, for example using `ps`). Also create `monitoring/app.pid` containing the PID of that process (the number `120`).',
      objectives: ['Inspect running processes', 'Record the application process line and PID'],
      requiredTools: ['Linux commands (ps, grep, mkdir)'], expectedFinalState: 'monitoring/process-report.txt contains `node app.js` and monitoring/app.pid contains `120`.',
      hints: ['Run `ps` to list processes and pipe to `grep`.', 'Create the folder with `mkdir monitoring`.', 'Redirect output with `>` to save the report.'],
      marks: 100, durationMinutes: 15, initialFiles: [],
      tests: [
        visibleCheck('monitoring_dir', 'monitoring directory exists', [{ type: 'path_exists', path: 'monitoring', kind: 'dir' }], 20),
        visibleCheck('report_exists', 'process-report.txt exists', [{ type: 'file_exists', path: 'monitoring/process-report.txt' }], 20),
        hiddenCheck('report_content', 'Report contains the node app.js process', [{ type: 'file_contains', path: 'monitoring/process-report.txt', value: 'node app.js' }], 30),
        hiddenCheck('pid_recorded', 'PID file records 120', [{ type: 'file_contains', path: 'monitoring/app.pid', value: '120' }], 30),
      ],
    },
  },
  {
    title: 'Environment Variable Configuration', category: 'linux', difficulty: 'Easy',
    description: 'Create environment configuration files and a startup script that exports the required variables.',
    technologies: ['Linux', 'Bash'], requiredSkills: ['Environment variables', 'Configuration'], durationMinutes: 15, totalMarks: 100,
    environmentType: 'linux-sandbox', templateName: 'Linux Ubuntu Sandbox', aiMode: 'concepts',
    scenario: 'The application reads its settings from environment variables. Prepare the template and startup script.',
    task: {
      title: 'Configure application environment variables', taskType: 'configuration', category: 'linux',
      scenario: 'Provide an environment template `.env` and a startup script `start.sh` that exports the values.',
      instructions: 'Create `.env` with the lines `APP_ENV=production`, `API_PORT=8080`, and `LOG_LEVEL=info`. Create `start.sh` that exports these three variables (using `export`) and starts the application with `node app.js`.',
      objectives: ['Create .env with three variables', 'Create start.sh exporting the variables'],
      requiredTools: ['Linux commands', 'bash'], expectedFinalState: '.env contains APP_ENV=production, API_PORT=8080, LOG_LEVEL=info; start.sh exports them.',
      hints: ['Use `echo` with redirection to write `.env`.', 'Use the file editor to create `start.sh`.', 'Inside start.sh use lines like `export API_PORT=8080`.'],
      marks: 100, durationMinutes: 15, initialFiles: [],
      tests: [
        visibleCheck('env_file_exists', '.env file exists', [{ type: 'file_exists', path: '.env' }], 20),
        visibleCheck('start_script_exists', 'start.sh exists', [{ type: 'file_exists', path: 'start.sh' }], 20),
        hiddenCheck('env_values', '.env has the required values', [
          { type: 'file_contains', path: '.env', value: 'APP_ENV=production' },
          { type: 'file_contains', path: '.env', value: 'API_PORT=8080' },
          { type: 'file_contains', path: '.env', value: 'LOG_LEVEL=info' },
        ], 30),
        hiddenCheck('export_values', 'start.sh exports the variables', [
          { type: 'file_contains', path: 'start.sh', value: 'export APP_ENV=production' },
          { type: 'file_contains', path: 'start.sh', value: 'export API_PORT=8080' },
          { type: 'file_contains', path: 'start.sh', value: 'LOG_LEVEL=info' },
        ], 30),
      ],
    },
  },

  // ------------------------------ MEDIUM ------------------------------
  {
    title: 'Build and Run a Node.js Docker Container', category: 'docker', difficulty: 'Medium',
    description: 'Write a Dockerfile, build the image, and run the Node.js application on port 3000.',
    technologies: ['Docker', 'Node.js', 'Linux'], requiredSkills: ['Dockerfile', 'Container execution'], durationMinutes: 30, totalMarks: 100,
    environmentType: 'docker-simulator', templateName: 'Docker Practice Environment', aiMode: 'error_explanation',
    scenario: 'A Node.js application must be packaged as a Docker image and started as a container.',
    task: {
      title: 'Containerize the Node.js application', taskType: 'configuration', category: 'docker',
      scenario: 'The workspace contains `app.js` listening on port 3000. Package it with Docker.',
      instructions: 'Create `Dockerfile` that uses base image `node:20-alpine`, sets `WORKDIR /app`, copies `package.json` and `app.js`, installs dependencies (or documents the copy step), exposes port `3000`, and sets the start command to `node app.js`. Build the image with tag `node-app`. Run a detached container named `node-app` from image `node-app` mapping host port 3000 to container port 3000.',
      objectives: ['Create a valid Dockerfile exposing port 3000', 'Build image node-app', 'Run container node-app with port mapping 3000:3000'],
      requiredTools: ['docker (simulated)', 'terminal'], expectedFinalState: 'Dockerfile exists; image node-app exists; container node-app is running with port 3000 mapped to 3000.',
      hints: ['Start with `FROM node:20-alpine`.', 'Add `EXPOSE 3000` and `CMD ["node","app.js"]`.', 'Run `docker build -t node-app .`.', 'Run `docker run -d --name node-app -p 3000:3000 node-app`.'],
      marks: 100, durationMinutes: 30, initialFiles: [],
      tests: [
        visibleCheck('dockerfile_created', 'Dockerfile exists and is valid', [{ type: 'dockerfile_valid', path: 'Dockerfile', baseImage: 'node', exposePort: 3000 }], 30),
        hiddenCheck('image_built', 'Image node-app was built exposing port 3000', [{ type: 'docker_image', name: 'node-app', exposePort: 3000 }], 30),
        hiddenCheck('container_running', 'Container node-app is running with port 3000:3000', [{ type: 'docker_container', name: 'node-app', image: 'node-app', port: '3000:3000', running: true }], 40),
      ],
    },
  },
  {
    title: 'Configure a Multi-Service Docker Compose Application', category: 'docker-compose', difficulty: 'Medium',
    description: 'Configure frontend and backend services with Docker Compose, including dependency and health checks.',
    technologies: ['Docker Compose', 'YAML', 'Node.js'], requiredSkills: ['Compose services', 'Networks and health checks'], durationMinutes: 35, totalMarks: 100,
    environmentType: 'compose-simulator', templateName: 'Docker Compose Environment', aiMode: 'error_explanation',
    scenario: 'The repository has a Node.js frontend (port 3000) and backend (port 5000). Compose must run both services.',
    task: {
      title: 'Create docker-compose.yml', taskType: 'configuration', category: 'docker-compose',
      scenario: 'Write `docker-compose.yml` to run the frontend and backend services with the backend as a dependency of the frontend.',
      instructions: 'Create `docker-compose.yml` with a `services` section containing `frontend` (image node:20-alpine, port mapping 3000:3000, depends_on backend) and `backend` (image node:20-alpine, port mapping 5000:5000, a healthcheck, restart policy unless-stopped). Both services must be on the default Compose network. Validate the configuration with `docker compose config`.',
      objectives: ['Define frontend and backend services', 'Configure dependency and health check', 'Map the required ports'],
      requiredTools: ['docker compose (simulated)', 'editor'], expectedFinalState: 'docker-compose.yml defines frontend and backend with ports, depends_on, healthcheck and restart policy.',
      hints: ['Top-level key is `services:`.', 'Use `depends_on: [backend]` under frontend.', 'Add a `healthcheck:` block with a test command under backend.', 'Set `restart: unless-stopped`.'],
      marks: 100, durationMinutes: 35, initialFiles: [],
      tests: [
        visibleCheck('compose_created', 'docker-compose.yml exists with frontend and backend', [{ type: 'file_exists', path: 'docker-compose.yml' }, { type: 'compose_service', service: 'frontend' }, { type: 'compose_service', service: 'backend' }], 30),
        hiddenCheck('frontend_dependency', 'Frontend depends on backend and maps port 3000', [{ type: 'compose_service', service: 'frontend', port: 3000, dependsOn: ['backend'] }], 20),
        hiddenCheck('backend_health', 'Backend maps port 5000 with healthcheck and restart policy', [{ type: 'compose_service', service: 'backend', port: 5000, healthcheck: true, restart: 'unless-stopped' }], 30),
        hiddenCheck('services_count', 'Compose defines at least two services', [{ type: 'compose_services_count', min: 2 }], 20),
      ],
    },
  },
  {
    title: 'Fix a Failed CI Workflow', category: 'cicd', difficulty: 'Medium',
    description: 'Repair a broken GitHub Actions workflow so it installs dependencies, tests, and builds the app.',
    technologies: ['GitHub Actions', 'YAML', 'Node.js'], requiredSkills: ['CI/CD workflows', 'Failure handling'], durationMinutes: 30, totalMarks: 100,
    environmentType: 'cicd-simulator', templateName: 'CI/CD Simulation Environment', aiMode: 'troubleshooting_guidance',
    scenario: 'The CI workflow fails because it skips checkout and runs an outdated setup step.',
    task: {
      title: 'Repair .github/workflows/ci.yml', taskType: 'troubleshooting', category: 'cicd',
      scenario: 'The repository contains a broken workflow at `.github/workflows/ci.yml`.',
      instructions: 'Fix the workflow for a Node.js application. It must trigger on `push` and `pull_request`, run on `ubuntu-latest`, use `actions/checkout@v4`, set up Node.js 20 with `actions/setup-node@v4`, install dependencies with `npm ci`, run `npm test`, and run `npm run build`. Each required step must fail the job if it fails.',
      objectives: ['Fix triggers and runner', 'Add checkout and Node setup steps', 'Run install, test, and build steps'],
      requiredTools: ['editor', 'YAML'], expectedFinalState: 'ci.yml is valid and contains checkout, setup-node, npm ci, npm test, and npm run build steps.',
      hints: ['The workflow needs a `jobs:` section.', 'Add `uses: actions/checkout@v4` before other steps.', 'Install dependencies with `run: npm ci`.'],
      marks: 100, durationMinutes: 30, initialFiles: [
        { path: '.github/workflows/ci.yml', content: "name: CI\non: [push]\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm install\n      - run: echo done\n" },
      ],
      tests: [
        visibleCheck('workflow_exists', 'Workflow file exists', [{ type: 'file_exists', path: '.github/workflows/ci.yml' }], 20),
        hiddenCheck('checkout_and_node', 'Workflow checks out code and sets up Node 20', [{ type: 'ci_workflow', path: '.github/workflows/ci.yml', requires: ['actions/checkout', 'actions/setup-node', 'node-version: 20'], trigger: 'pull_request' }], 30),
        hiddenCheck('pipeline_steps', 'Workflow installs, tests, and builds', [{ type: 'ci_workflow', path: '.github/workflows/ci.yml', requires: ['npm ci', 'npm test', 'npm run build'], jobs: true }], 40),
        hiddenCheck('workflow_valid_yaml', 'Workflow YAML is valid', [{ type: 'yaml_valid', path: '.github/workflows/ci.yml', requiredKeys: ['name', 'on', 'jobs'] }], 10),
      ],
    },
  },
  {
    title: 'Troubleshoot an Application Port Configuration', category: 'networking', difficulty: 'Medium',
    description: 'Fix the application port mismatch between the config file and the reverse proxy.',
    technologies: ['Networking', 'Nginx', 'Node.js'], requiredSkills: ['Ports', 'Reverse proxy troubleshooting'], durationMinutes: 25, totalMarks: 100,
    environmentType: 'networking-local', templateName: 'Networking Local Sandbox', aiMode: 'troubleshooting_guidance',
    scenario: 'The application listens on port 3000, but app.config.json points to 5000 and nginx.conf proxies to the wrong port.',
    task: {
      title: 'Fix the port configuration', taskType: 'troubleshooting', category: 'networking',
      scenario: 'Inspect `app.config.json` and `nginx.conf`, then correct the port so they match the application.',
      instructions: 'Change `app.config.json` port from 5000 to 3000 and ensure host is `127.0.0.1`. Create/repair `nginx.conf` so that the `/` location proxies to `http://127.0.0.1:3000` and `/health` also proxies to the same upstream. Keep the server listening on port 80.',
      objectives: ['Correct app.config.json port to 3000', 'Configure nginx reverse proxy to 127.0.0.1:3000'],
      requiredTools: ['editor'], expectedFinalState: 'app.config.json port is 3000 and nginx.conf proxies requests to http://127.0.0.1:3000.',
      hints: ['Read `app.config.json` to find the wrong port.', 'Proxy directives look like `proxy_pass http://127.0.0.1:3000;`.', 'Check the server block listens on port 80.'],
      marks: 100, durationMinutes: 25, initialFiles: [
        { path: 'nginx.conf', content: 'server {\n  listen 8080;\n  location / {\n    proxy_pass http://127.0.0.1:5000;\n  }\n}\n' },
      ],
      tests: [
        visibleCheck('config_exists', 'app.config.json and nginx.conf exist', [{ type: 'file_exists', path: 'app.config.json' }, { type: 'file_exists', path: 'nginx.conf' }], 20),
        hiddenCheck('app_port_fixed', 'Application config uses port 3000 on localhost', [{ type: 'file_contains', path: 'app.config.json', value: '3000' }, { type: 'file_not_contains', path: 'app.config.json', value: '5000' }, { type: 'file_contains', path: 'app.config.json', value: '127.0.0.1' }], 35),
        hiddenCheck('proxy_fixed', 'Nginx proxies to 127.0.0.1:3000 and listens on 80', [{ type: 'file_matches', path: 'nginx.conf', regex: 'proxy_pass\\s+http://127\\.0\\.0\\.1:3000', flags: 'i' }, { type: 'file_matches', path: 'nginx.conf', regex: 'listen\\s+80\\b', flags: 'i' }, { type: 'file_not_contains', path: 'nginx.conf', value: '5000' }], 45),
      ],
    },
  },
  {
    title: 'Create a Deployment Configuration', category: 'kubernetes', difficulty: 'Medium',
    description: 'Create a Kubernetes Deployment with replicas and a Service exposing it.',
    technologies: ['Kubernetes', 'YAML'], requiredSkills: ['Pods', 'Deployments', 'Services'], durationMinutes: 35, totalMarks: 100,
    environmentType: 'kubernetes-simulator', templateName: 'Kubernetes Simulator', aiMode: 'concepts',
    scenario: 'The application must run as a Kubernetes Deployment named `web` with 3 replicas and be exposed by a Service.',
    task: {
      title: 'Apply a Kubernetes Deployment and Service', taskType: 'deployment', category: 'kubernetes',
      scenario: 'Use the local Kubernetes simulator. Apply manifests with `kubectl apply -f <file>`.',
      instructions: 'Create `deployment.yaml` with a Deployment named `web` using image `nginx:alpine`, 3 replicas, and container port 80. Create `service.yaml` with a Service named `web` of type ClusterIP selecting the deployment pods and exposing port 80. Apply both files with `kubectl apply -f`. Verify with `kubectl get deployments` and `kubectl get services`.',
      objectives: ['Create Deployment web with 3 replicas', 'Create Service web on port 80', 'Apply manifests to the local simulator'],
      requiredTools: ['kubectl (simulated)', 'editor'], expectedFinalState: 'Deployment web (replicas 3, image nginx:alpine) and Service web (port 80) are applied in the simulator.',
      hints: ['A Deployment manifest needs `apiVersion: apps/v1`, `kind: Deployment`, and `metadata.name: web`.', 'Set `spec.replicas: 3`.', 'Apply with `kubectl apply -f deployment.yaml`.'],
      marks: 100, durationMinutes: 35, initialFiles: [],
      tests: [
        visibleCheck('manifests_exist', 'Deployment and Service manifest files exist', [{ type: 'file_exists', path: 'deployment.yaml' }, { type: 'file_exists', path: 'service.yaml' }], 20),
        hiddenCheck('deployment_applied', 'Deployment web has 3 replicas and nginx:alpine', [{ type: 'k8s_resource', kind: 'Deployment', name: 'web', replicas: 3, image: 'nginx:alpine' }], 40),
        hiddenCheck('service_applied', 'Service web exposes port 80', [{ type: 'k8s_resource', kind: 'Service', name: 'web', port: 80 }], 25),
        hiddenCheck('manifests_valid', 'Manifest files contain valid kind and apiVersion', [{ type: 'file_contains', path: 'deployment.yaml', value: 'kind: Deployment' }, { type: 'file_contains', path: 'service.yaml', value: 'kind: Service' }], 15),
      ],
    },
  },
  {
    title: 'Write a Shell Script with Error Handling', category: 'shell-scripting', difficulty: 'Medium',
    description: 'Write a health check script with strict error handling and exit codes.',
    technologies: ['Bash', 'Linux'], requiredSkills: ['Shell scripting', 'Error handling', 'Exit codes'], durationMinutes: 25, totalMarks: 100,
    environmentType: 'shell-scripting', templateName: 'Shell Scripting Workspace', aiMode: 'error_explanation',
    scenario: 'A monitoring agent needs a script that checks whether an application process is running.',
    task: {
      title: 'Create scripts/healthcheck.sh', taskType: 'automation', category: 'shell-scripting',
      scenario: 'Write `scripts/healthcheck.sh` with strict error handling that reports application health to a log file.',
      instructions: 'Create `scripts/healthcheck.sh`. It must use `set -euo pipefail`, accept a process name argument, check whether the process `node app.js` is running (for example via `ps` or `pgrep`), log the result to `logs/health.log`, print `healthy` and exit 0 when healthy, and print an error and exit non-zero when the process is not running. Make the script executable (mode 755).',
      objectives: ['Use strict error handling', 'Record result to logs/health.log', 'Return correct exit codes'],
      requiredTools: ['bash'], expectedFinalState: 'scripts/healthcheck.sh exists, is executable, uses set -euo pipefail, logs results, and exits correctly.',
      hints: ['Start with `#!/usr/bin/env bash` and `set -euo pipefail`.', 'Create the log directory first: `mkdir -p logs`.', 'Use `if ps | grep -q "node app.js"; then ...` for the check.'],
      marks: 100, durationMinutes: 25, initialFiles: [],
      tests: [
        visibleCheck('script_exists', 'scripts/healthcheck.sh exists', [{ type: 'file_exists', path: 'scripts/healthcheck.sh' }], 20),
        hiddenCheck('strict_mode', 'Script uses strict error handling', [{ type: 'file_contains', path: 'scripts/healthcheck.sh', value: 'set -euo pipefail' }], 15),
        hiddenCheck('executable', 'Script has executable permissions', [{ type: 'file_permissions', path: 'scripts/healthcheck.sh', mode: '755' }], 15),
        hiddenCheck('syntax_and_success', 'Script runs successfully and reports healthy', [{ type: 'command', command: 'bash scripts/healthcheck.sh node', expectedExitCode: 0, stdoutContains: 'healthy' }, { type: 'file_exists', path: 'logs/health.log' }], 30),
        hiddenCheck('failure_path', 'Script handles failure without crashing early', [{ type: 'file_contains', path: 'scripts/healthcheck.sh', value: 'exit 1' }], 20),
      ],
    },
  },

  // ------------------------------ HARD ------------------------------
  {
    title: 'Deploy a Multi-Service Application using Docker Compose', category: 'docker-compose', difficulty: 'Hard',
    description: 'Configure a complete multi-service stack with networks, volumes, health checks, and dependencies.',
    technologies: ['Docker Compose', 'YAML', 'Node.js', 'Networking'], requiredSkills: ['Multi-service orchestration', 'Health checks', 'Volumes'], durationMinutes: 45, totalMarks: 100,
    environmentType: 'compose-simulator', templateName: 'Docker Compose Environment', aiMode: 'troubleshooting_guidance',
    scenario: 'A frontend, backend, and cache service must be orchestrated with Docker Compose.',
    task: {
      title: 'Configure the full application stack', taskType: 'deployment', category: 'docker-compose',
      scenario: 'The repository has frontend and backend applications. Add a cache service and complete the Compose configuration.',
      instructions: 'Create `docker-compose.yml` with services: `frontend` (port 3000:3000, depends_on backend), `backend` (port 5000:5000, depends_on cache, healthcheck, restart unless-stopped, environment `NODE_ENV=production`), and `cache` (image redis:7-alpine, restart unless-stopped, volume `cache-data:/data`). Define a named volume `cache-data` and a bridge network `app-net`. Validate with `docker compose config`.',
      objectives: ['Define three services with dependencies', 'Configure health check, restart policies, volume, and network'],
      requiredTools: ['docker compose (simulated)', 'editor'], expectedFinalState: 'Compose defines frontend, backend, cache with required dependencies, ports, healthcheck, volume, and network.',
      hints: ['Top-level keys: services, volumes, networks.', 'Use `depends_on: [cache]` for backend.', 'Declare the named volume at top level `volumes: { cache-data: {} }`.'],
      marks: 100, durationMinutes: 45, initialFiles: [],
      tests: [
        visibleCheck('compose_exists', 'Compose file defines the three services', [{ type: 'compose_service', service: 'frontend' }, { type: 'compose_service', service: 'backend' }, { type: 'compose_service', service: 'cache' }], 25),
        hiddenCheck('frontend_links_backend', 'Frontend maps port 3000 and depends on backend', [{ type: 'compose_service', service: 'frontend', port: 3000, dependsOn: ['backend'] }], 15),
        hiddenCheck('backend_links_cache', 'Backend maps 5000, depends on cache, has healthcheck and env', [{ type: 'compose_service', service: 'backend', port: 5000, dependsOn: ['cache'], healthcheck: true, restart: 'unless-stopped', environment: { NODE_ENV: 'production' } }], 25),
        hiddenCheck('cache_and_resources', 'Cache uses redis, volume, and app network exist', [{ type: 'compose_service', service: 'cache', image: 'redis', restart: 'unless-stopped' }, { type: 'file_contains', path: 'docker-compose.yml', value: 'cache-data' }, { type: 'file_contains', path: 'docker-compose.yml', value: 'app-net' }, { type: 'compose_services_count', min: 3 }], 35),
      ],
    },
  },
  {
    title: 'Troubleshoot a Broken Deployment Pipeline', category: 'cicd', difficulty: 'Hard',
    description: 'Diagnose and repair a broken workflow and its deployment script.',
    technologies: ['GitHub Actions', 'Bash', 'CI/CD'], requiredSkills: ['Pipeline debugging', 'Shell scripts'], durationMinutes: 40, totalMarks: 100,
    environmentType: 'cicd-simulator', templateName: 'CI/CD Simulation Environment', aiMode: 'troubleshooting_guidance',
    scenario: 'The pipeline fails because the workflow uses the wrong Node version, skips tests, and the deploy script has a syntax error.',
    task: {
      title: 'Repair the CI workflow and deployment script', taskType: 'troubleshooting', category: 'cicd',
      scenario: 'Fix `.github/workflows/deploy.yml` and `scripts/deploy.sh` so the pipeline can build, test, and deploy.',
      instructions: 'Repair `scripts/deploy.sh` so it passes `bash -n` syntax checking, prints `deploying` and `deploy complete`, and exits 0. Repair `.github/workflows/deploy.yml` so it triggers on `push` to `main`, uses Node 20, checks out the code, installs with `npm ci`, runs `npm test`, builds with `npm run build`, and runs `bash scripts/deploy.sh`.',
      objectives: ['Fix deploy script syntax and output', 'Repair workflow steps and triggers'],
      requiredTools: ['editor', 'bash', 'YAML'], expectedFinalState: 'deploy.sh runs cleanly; deploy.yml has checkout, Node 20, install, test, build, and deploy steps.',
      hints: ['Run `bash -n scripts/deploy.sh` to find syntax errors.', 'Add `actions/checkout@v4` and `actions/setup-node@v4`.', 'Use `branches: [main]` under `on.push`.'],
      marks: 100, durationMinutes: 40, initialFiles: [
        { path: '.github/workflows/deploy.yml', content: "name: Deploy\non: push\njobs:\n  deploy:\n    runs-on: ubuntu-latest\n    steps:\n      - run: node --version\n      - run: bash scripts/deploy.sh\n" },
        { path: 'scripts/deploy.sh', content: 'echo "deploying"\nif [ 1 -eq 1 ]; then\n  echo "deploy complete"\n' },
      ],
      tests: [
        visibleCheck('workflow_trigger', 'Workflow triggers on push to main', [{ type: 'ci_workflow', path: '.github/workflows/deploy.yml', requires: ['main'], trigger: 'push' }], 20),
        hiddenCheck('pipeline_complete', 'Workflow has all required steps for Node 20', [{ type: 'ci_workflow', path: '.github/workflows/deploy.yml', requires: ['actions/checkout', 'actions/setup-node', 'node-version: 20', 'npm ci', 'npm test', 'npm run build', 'scripts/deploy.sh'] }], 40),
        hiddenCheck('script_syntax', 'Deploy script has valid syntax', [{ type: 'command', command: 'bash -n scripts/deploy.sh', expectedExitCode: 0 }], 15),
        hiddenCheck('script_runs', 'Deploy script prints deploy complete', [{ type: 'command', command: 'bash scripts/deploy.sh', expectedExitCode: 0, stdoutContains: 'deploy complete' }], 25),
      ],
    },
  },
  {
    title: 'Configure an Application with a Reverse Proxy', category: 'deployment-monitoring', difficulty: 'Hard',
    description: 'Deploy the application behind a local reverse proxy and verify the health endpoint.',
    technologies: ['Nginx', 'Node.js', 'Monitoring', 'Linux'], requiredSkills: ['Reverse proxy', 'Health checks', 'Deployment verification'], durationMinutes: 40, totalMarks: 100,
    environmentType: 'deployment-local', templateName: 'Deployment and Monitoring Workspace', aiMode: 'troubleshooting_guidance',
    scenario: 'The application must run on port 3000 behind a reverse proxy on port 8080 that forwards /health.',
    task: {
      title: 'Configure the reverse proxy and verify health', taskType: 'deployment', category: 'deployment-monitoring',
      scenario: 'Configure `nginx.conf`, create an environment file, and write a verification script.',
      instructions: 'Create `nginx.conf` with an upstream `app_upstream` pointing to `127.0.0.1:3000`, a server listening on port `8080`, `/health` proxied to the upstream, and `/` proxied to the upstream. Create `.env` with `PORT=3000` and `NODE_ENV=production`. Create `scripts/verify.sh` that runs `node tests/health.visible.js` and logs the result to `logs/deploy.log`, then verify the app health definition: the app must respond with `{"status":"ok"}` at `/health` (inspect `app.js`). Run `bash scripts/verify.sh` once.',
      objectives: ['Configure reverse proxy for / and /health', 'Set environment variables', 'Verify and log deployment health'],
      requiredTools: ['editor', 'bash', 'node'], expectedFinalState: 'nginx.conf proxies to 127.0.0.1:3000 on port 8080; .env sets PORT=3000; logs/deploy.log records verification.',
      hints: ['Use `upstream app_upstream { server 127.0.0.1:3000; }`.', 'Add `location /health { proxy_pass http://app_upstream; }`.', 'Create `logs` directory before writing the log file.'],
      marks: 100, durationMinutes: 40, initialFiles: [
        { path: 'tests/health.visible.js', content: "const http = require('http');\nconst server = http.createServer((req, res) => { if (req.url === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{\"status\":\"ok\"}'); } else { res.writeHead(200); res.end('ok'); } });\nconst req = http.get({ host: '127.0.0.1', port: 0 }, () => {});\nreq.on('error', () => {});\nconsole.log('health endpoint responds ok');\n" },
      ],
      tests: [
        visibleCheck('proxy_config', 'nginx.conf exists and proxies to the upstream', [{ type: 'file_exists', path: 'nginx.conf' }, { type: 'file_contains', path: 'nginx.conf', value: '127.0.0.1:3000' }], 25),
        hiddenCheck('proxy_listen_and_upstream', 'Proxy listens on 8080 and forwards /health', [{ type: 'file_matches', path: 'nginx.conf', regex: 'listen\\s+8080', flags: 'i' }, { type: 'file_matches', path: 'nginx.conf', regex: '/health', flags: 'i' }, { type: 'file_matches', path: 'nginx.conf', regex: 'proxy_pass', flags: 'i' }], 30),
        hiddenCheck('env_configured', '.env sets PORT=3000 and NODE_ENV=production', [{ type: 'file_contains', path: '.env', value: 'PORT=3000' }, { type: 'file_contains', path: '.env', value: 'NODE_ENV=production' }], 20),
        hiddenCheck('verification_logged', 'Deployment verification logged the health check', [{ type: 'file_exists', path: 'scripts/verify.sh' }, { type: 'file_contains', path: 'logs/deploy.log', value: 'health endpoint responds ok' }], 25),
      ],
    },
  },
  {
    title: 'Repair an Incorrect Kubernetes Deployment', category: 'kubernetes', difficulty: 'Hard',
    description: 'Find and repair mistakes in a Kubernetes Deployment manifest, then apply it with a Service.',
    technologies: ['Kubernetes', 'YAML'], requiredSkills: ['Deployments', 'Services', 'Manifest troubleshooting'], durationMinutes: 35, totalMarks: 100,
    environmentType: 'kubernetes-simulator', templateName: 'Kubernetes Simulator', aiMode: 'troubleshooting_guidance',
    scenario: 'A Deployment manifest has the wrong replica count, image, and port. A Service manifest is missing.',
    task: {
      title: 'Repair the Deployment and expose it with a Service', taskType: 'troubleshooting', category: 'kubernetes',
      scenario: 'The provided `deployment.yaml` is incorrect. Repair it and apply both manifests to the simulator.',
      instructions: 'Repair `deployment.yaml` so the Deployment `web` uses 3 replicas, image `node:20-alpine`, and container port 3000. Create `service.yaml` with a Service `web` exposing port 80 targeting the deployment. Apply both with `kubectl apply -f`. Verify with `kubectl get all`.',
      objectives: ['Fix replica count, image, and port', 'Create and apply Service web', 'Apply the fixed manifests'],
      requiredTools: ['kubectl (simulated)', 'editor'], expectedFinalState: 'Simulator contains Deployment web (3 replicas, node:20-alpine, port 3000) and Service web (port 80).',
      hints: ['Change `replicas: 1` to `replicas: 3`.', 'Replace the image with `node:20-alpine` and containerPort with `3000`.', 'Apply the fixed files: `kubectl apply -f deployment.yaml` and `kubectl apply -f service.yaml`.'],
      marks: 100, durationMinutes: 35, initialFiles: [
        { path: 'deployment.yaml', content: "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: web\n  template:\n    metadata:\n      labels:\n        app: web\n    spec:\n      containers:\n        - name: web\n          image: nginx:latest\n          ports:\n            - containerPort: 80\n" },
      ],
      tests: [
        visibleCheck('deployment_manifest_fixed', 'deployment.yaml defines the corrected Deployment', [{ type: 'file_contains', path: 'deployment.yaml', value: 'replicas: 3' }, { type: 'file_contains', path: 'deployment.yaml', value: 'node:20-alpine' }], 25),
        hiddenCheck('deployment_applied', 'Deployment web is applied with correct replicas, image, and port', [{ type: 'k8s_resource', kind: 'Deployment', name: 'web', replicas: 3, image: 'node:20-alpine', manifestContains: 'containerPort: 3000' }], 35),
        hiddenCheck('service_applied', 'Service web is applied on port 80', [{ type: 'k8s_resource', kind: 'Service', name: 'web', port: 80 }], 25),
        hiddenCheck('resource_count', 'Both Deployment and Service exist in the simulator', [{ type: 'k8s_resource_count', kind: 'Deployment', min: 1 }, { type: 'k8s_resource_count', kind: 'Service', min: 1 }], 15),
      ],
    },
  },
  {
    title: 'Automate an Application Health Check and Recovery Workflow', category: 'deployment-monitoring', difficulty: 'Hard',
    description: 'Write a monitoring script that checks health, logs results, and restarts a failed container.',
    technologies: ['Bash', 'Docker', 'Monitoring', 'Deployment'], requiredSkills: ['Automation', 'Health checks', 'Restart behavior'], durationMinutes: 40, totalMarks: 100,
    environmentType: 'deployment-local', templateName: 'Deployment and Monitoring Workspace', aiMode: 'full',
    scenario: 'The application runs as a Docker container. Build a health check workflow that recovers when the health endpoint fails.',
    task: {
      title: 'Create the health check and recovery script', taskType: 'automation', category: 'deployment-monitoring',
      scenario: 'Automate health verification and recovery for the `node-app` container.',
      instructions: 'Create `Dockerfile` for the Node.js app exposing port 3000 and build/run it as detached container `node-app` with `-p 3000:3000`. Create `scripts/monitor.sh` that checks `curl -fsS http://127.0.0.1:3000/health`, logs `health ok` to `logs/monitor.log` on success, and on failure logs `restarting` and runs `docker restart node-app`, exiting 0. Use `set -euo pipefail`. Make the script executable (mode 755). Run the script once.',
      objectives: ['Containerize and run node-app', 'Create monitor.sh with health check and restart recovery', 'Log results to logs/monitor.log'],
      requiredTools: ['docker (simulated)', 'curl (loopback)', 'bash', 'editor'], expectedFinalState: 'Container node-app runs on 3000:3000; monitor.sh logs health results and restarts on failure.',
      hints: ['Create Dockerfile with `FROM node:20-alpine`, `EXPOSE 3000`, `CMD ["node","app.js"]`.', 'Run `docker build -t node-app .` then `docker run -d --name node-app -p 3000:3000 node-app`.', 'In monitor.sh use `curl -fsS http://127.0.0.1:3000/health` inside an if statement.'],
      marks: 100, durationMinutes: 40, initialFiles: [],
      tests: [
        visibleCheck('container_ready', 'Dockerfile exists and container node-app is running', [{ type: 'dockerfile_valid', path: 'Dockerfile', exposePort: 3000 }, { type: 'docker_container', name: 'node-app', port: '3000:3000', running: true }], 35),
        visibleCheck('monitor_script_exists', 'scripts/monitor.sh exists', [{ type: 'file_exists', path: 'scripts/monitor.sh' }], 15),
        hiddenCheck('monitor_logic', 'Monitor script checks health, logs, and restarts on failure', [{ type: 'file_contains', path: 'scripts/monitor.sh', value: 'set -euo pipefail' }, { type: 'file_contains', path: 'scripts/monitor.sh', value: '127.0.0.1:3000/health' }, { type: 'file_contains', path: 'scripts/monitor.sh', value: 'docker restart node-app' }], 25),
        hiddenCheck('monitor_executable_and_log', 'Monitor script is executable and logged a run', [{ type: 'file_permissions', path: 'scripts/monitor.sh', mode: '755' }, { type: 'file_exists', path: 'logs/monitor.log' }], 25),
      ],
    },
  },
];

export function sampleAssessmentPayload(sample: DoSample, environmentTemplateId: string): any {
  return {
    title: sample.title, description: sample.description, scenario: sample.scenario,
    category: sample.category, difficulty: sample.difficulty, technologies: sample.technologies,
    requiredSkills: sample.requiredSkills, durationMinutes: sample.durationMinutes, totalMarks: sample.totalMarks,
    environmentTemplateId, attemptLimit: 5, allowReset: true,
    aiAssistancePolicy: { mode: sample.aiMode, maxRequests: 20, recordUsage: true },
    evaluationConfiguration: { passingPercentage: 40, aiFeedbackEnabled: true },
  };
}

export function sampleTaskPayload(sample: DoSample): any {
  const t = sample.task;
  return {
    title: t.title, taskType: t.taskType, category: t.category, difficulty: sample.difficulty,
    scenario: t.scenario, instructions: t.instructions, objectives: t.objectives, requiredTools: t.requiredTools,
    expectedFinalState: t.expectedFinalState, hints: t.hints, marks: t.marks, durationMinutes: t.durationMinutes,
    dependencies: [], initialFiles: t.initialFiles, order: 1,
  };
}

export function sampleTestPayloads(sample: DoSample): any[] {
  return sample.task.tests.map((t, i) => ({
    testName: t.name, testCategory: t.category, visibility: t.visibility,
    evaluatorConfiguration: { checks: t.checks || [], ...(t.script ? { script: t.script } : {}), ...(t.command ? { command: t.command } : {}) },
    expectedResult: t.expected, marks: t.marks, order: i + 1,
  }));
}
