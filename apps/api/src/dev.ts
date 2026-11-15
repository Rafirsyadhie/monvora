/** Local development server: `npm run dev:api`. Not used on Vercel. */
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

const { default: app } = await import('./app.js');
const port = Number(process.env.PORT ?? 4000);

app.listen(port, () => {
  console.log(`Monvora API listening on http://localhost:${port}`);
});
