import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../api/src/server.js';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(TEST_DIR, '..');
const ROOT_DIR = path.resolve(WEB_DIR, '..');
const DIST_DIR = path.join(WEB_DIR, 'dist');

describe('Production single-origin serving & deployment artifacts', () => {
  const servers = [];

  afterEach(async () => {
    while (servers.length) {
      const s = servers.pop();
      await new Promise((r) => s.close(r));
    }
  });

  it('serves built React frontend and /api/health from the same Express origin without localhost leaks', async () => {
    expect(fs.existsSync(path.join(DIST_DIR, 'index.html'))).toBe(true);

    const { app } = createApp({
      staticDir: DIST_DIR,
      env: { SARVAM_API_KEY: '', LLM_API_KEY: '' },
    });
    const server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    servers.push(server);
    const { port } = server.address();
    const origin = `http://127.0.0.1:${port}`;

    const htmlRes = await fetch(`${origin}/`);
    expect(htmlRes.status).toBe(200);
    const html = await htmlRes.text();
    expect(html).toContain('<div id="root"></div>');

    const healthRes = await fetch(`${origin}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = await healthRes.json();
    expect(health.status).toBe('ok');
    expect(health.provider).toBe('sarvam');

    const missingApi = await fetch(`${origin}/api/nonexistent`);
    expect(missingApi.status).toBe(404);
    expect(await missingApi.json()).toEqual({ error: 'not_found' });

    // Inspect built JS bundles to ensure no secrets or localhost API endpoints exist.
    const assetsDir = path.join(DIST_DIR, 'assets');
    const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
    expect(jsFiles.length).toBeGreaterThan(0);
    for (const file of jsFiles) {
      const bundle = fs.readFileSync(path.join(assetsDir, file), 'utf8');
      expect(bundle).toContain('/api/health');
      expect(bundle).toContain('/api/chat');
      expect(bundle).toContain('/api/transcribe');
      expect(bundle).toContain('/api/speak');
      expect(bundle).not.toMatch(/http:\/\/localhost:\d+/i);
      expect(bundle).not.toMatch(/http:\/\/127\.0\.0\.1:\d+/i);
      expect(bundle).not.toContain('sk_');
    }
  });

  it('provides valid render.yaml, root Dockerfile, and .env.example without committed secrets', () => {
    const renderYaml = fs.readFileSync(path.join(ROOT_DIR, 'render.yaml'), 'utf8');
    expect(renderYaml).toContain('runtime: docker');
    expect(renderYaml).toContain('dockerfilePath: ./Dockerfile');
    expect(renderYaml).toContain('region: singapore');
    expect(renderYaml).toContain('healthCheckPath: /api/health');
    expect(renderYaml).toContain('key: SARVAM_API_KEY');
    expect(renderYaml).toContain('sync: false');
    expect(renderYaml).toContain('value: saaras:v4');
    expect(renderYaml).toContain('value: sarvam-105b-conversations');
    expect(renderYaml).toContain('value: bulbul:v4-flash');
    expect(renderYaml).toContain('value: gokul_ta_narration');

    const dockerfile = fs.readFileSync(path.join(ROOT_DIR, 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('FROM node:20-alpine AS web-build');
    expect(dockerfile).toContain('CMD ["node", "src/server.js"]');

    const envExample = fs.readFileSync(path.join(ROOT_DIR, '.env.example'), 'utf8');
    expect(envExample).toMatch(/^SARVAM_API_KEY=\s*$/m);
    expect(envExample).toContain('SARVAM_STT_MODEL=saaras:v4');
    expect(envExample).toContain('SARVAM_LLM_MODEL=sarvam-105b-conversations');
  });
});
