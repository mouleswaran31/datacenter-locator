import { getApp } from './app.js';

const port = Number(process.env.PORT ?? 4000);
const app = getApp();

app.listen(port, () => {
  console.log(`GridAtlas API listening on http://localhost:${port}`);
});
