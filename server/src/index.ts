import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import aiProxyRouter from './features/ai-proxy/route.js';
import coursesRouter from './features/courses/route.js';
import weatherRouter from './features/weather/route.js';
import syncRouter from './features/sync/route.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Feature routes
app.use('/api/chat', aiProxyRouter);
app.use('/api/weather', weatherRouter);

app.use('/api/courses', coursesRouter);
app.use('/api/sync', syncRouter);

app.listen(PORT, () => {
  console.log(`FairwayIQ server running on port ${PORT}`);
});

export default app;
