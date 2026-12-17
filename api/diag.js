/* Temporary deployment diagnostic endpoint. Remove once production is healthy. */
export default {
  async fetch() {
    const out = { node: process.version, vercel: process.env.VERCEL === '1' };
    try {
      const fs = await import('node:fs');
      out.cwd = process.cwd();
      out.top = fs.readdirSync('.').slice(0, 30);
      out.manifest = fs.existsSync('dist/.vite/manifest.json');
      out.serverDir = fs.existsSync('server');
    } catch (error) {
      out.fsError = String((error && error.stack) || error);
    }
    try {
      const sharp = (await import('sharp')).default;
      out.sharp = `ok ${sharp.versions ? sharp.versions.sharp : ''}`;
    } catch (error) {
      out.sharp = String((error && error.stack) || error);
    }
    try {
      const hono = await import('hono');
      out.hono = `ok ${typeof hono.Hono}`;
    } catch (error) {
      out.hono = String((error && error.stack) || error);
    }
    try {
      const entry = await import('../server/entry.js');
      out.entry = `ok ${typeof entry.default.fetch}`;
    } catch (error) {
      out.entryError = String((error && error.stack) || error);
    }
    return Response.json(out);
  },
};
