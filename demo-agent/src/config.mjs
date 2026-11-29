import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = process.env.DEMO_AGENT_CONFIG || path.resolve(__dirname, '..', 'services.json');

export const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));

for (const s of config.services) {
  if (!Number.isInteger(s.port) || s.port < 1 || s.port > 65535) throw new Error(`Bad port for ${s.id}`);
  s.jarPath = path.resolve(s.dir, s.jar);
  s.args = Array.isArray(s.args) ? s.args.map(String) : [];
  // Strings that must appear in the command line of a process before the agent will stop it.
  s.signatures = [path.basename(s.jar), ...(s.mainClasses || [])].map((x) => x.toLowerCase());
}

export const servicesById = new Map(config.services.map((s) => [s.id, s]));
export const databasesById = new Map(config.databases.map((d) => [d.id, d]));

/** Parse a Spring application.properties file (simple key=value format). */
export function readSpringProperties(service) {
  const file = path.join(service.dir, 'src', 'main', 'resources', 'application.properties');
  const props = {};
  if (!fs.existsSync(file)) return props;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    const idx = line.search(/[=:]/);
    if (idx < 0) continue;
    props[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return props;
}
