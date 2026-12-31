import app from './app.js';
import { ensureIndexes } from './config/database.js';

const port = Number(process.env.PORT) || 5000;
await ensureIndexes();
app.listen(port, () => console.log(`CaterPro API listening on http://localhost:${port}`));
