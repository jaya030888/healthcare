import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { createInstagramService } from './services/instagramService.js';
import { createInstagramRouter } from './routes/instagram.js';

export function createApp(options = {}) {
    const app = express();
    const instagramService = options.instagramService || createInstagramService();

    const defaultOrigins = [
        'https://amitihealthcare.org',
        'https://www.amitihealthcare.org'
    ];
    const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);

    const allowedOrigins = new Set([...defaultOrigins, ...configuredOrigins]);
    if (process.env.NODE_ENV !== 'production') {
        allowedOrigins.add('http://localhost:3000');
        allowedOrigins.add('http://localhost:5500');
        allowedOrigins.add('http://localhost:8000');
        allowedOrigins.add('http://127.0.0.1:5500');
        allowedOrigins.add('http://127.0.0.1:8000');
    }

    app.use((_req, res, next) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        next();
    });

    app.use(
        cors({
            origin(origin, callback) {
                // Allow same-origin / server-to-server / curl requests without Origin header
                if (!origin) return callback(null, true);
                if (allowedOrigins.has(origin)) return callback(null, true);
                return callback(new Error('Origin not allowed by CORS'));
            },
            methods: ['GET'],
            optionsSuccessStatus: 204
        })
    );

    app.use(express.json());
    app.use('/api/instagram', createInstagramRouter(instagramService));

    app.get('/', (_req, res) => {
        res.json({
            service: 'Amiti Healthcare Instagram API',
            status: 'running'
        });
    });

    // Global error handler (never leaks tokens or stack traces in production)
    app.use((err, _req, res, _next) => {
        if (err?.message === 'Origin not allowed by CORS') {
            return res.status(403).json({ error: 'CORS policy: origin not allowed.' });
        }
        return res.status(500).json({ error: 'Internal server error.' });
    });

    return app;
}

const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
    const port = Number(process.env.PORT) || 3001;
    const app = createApp();
    app.listen(port, () => {
        console.log(`Amiti Instagram API listening on port ${port}`);
    });
}
