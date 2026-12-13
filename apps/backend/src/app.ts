import express, { Request, Response } from 'express';
import compression from 'compression';
import cors from 'cors';
import dotenv from 'dotenv';
import routes from './routes';
import { errorHandler } from './middlewares/error.middleware';

dotenv.config();

const app = express();

app.use(
  compression({
    threshold: 1024,
    filter: (req, res) => {
      const contentType = res.getHeader('Content-Type');
      if (
        typeof contentType === 'string' &&
        (contentType.includes('application/pdf') || contentType.includes('image/'))
      ) {
        return false;
      }
      return compression.filter(req, res);
    },
  })
);
app.use(cors());
app.use(
  express.json({
    limit: "10mb",
    verify: (req: any, _res, buf) => {
      // Preserve exact raw payload buffer for Razorpay webhook HMAC verification
      if (req.originalUrl && req.originalUrl.includes("/payments/webhook")) {
        req.rawBody = buf;
      }
    },
  })
);

app.get('/', (req: Request, res: Response) => {
  res.status(200).json({
    status: 'success',
    message: 'Backend API is running smoothly',
  });
});

// All routes
app.use('/api', routes);

// Global Error Handler
app.use(errorHandler);

export default app;
