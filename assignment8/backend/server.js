const path = require('node:path');
const dotenv = require('dotenv');
dotenv.config({ path: path.join(__dirname, '.env') });

const cors = require('cors');
const express = require('express');
const mongoose = require('mongoose');
const { errorHandler, fail } = require('./utils/http');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const roleRoutes = require('./routes/roles');
const permissionRoutes = require('./routes/permissions');

const app = express();
const port = Number(process.env.PORT || 3001);
const allowedOrigins = new Set(
  (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);

app.disable('x-powered-by');
app.use(
  cors({
    origin(origin, callback) {
      // Requests không có Origin (ví dụ curl/Postman) không dùng CORS.
      callback(null, !origin || allowedOrigins.has(origin));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    exposedHeaders: ['Location'],
  }),
);
app.use(express.json({ limit: '100kb' }));

// Render serves the Assignment 8 UI and API from one origin. The local
// frontend remains on its own static server and can use CORS_ORIGINS.
app.use('/assignment8/frontend', express.static(path.join(__dirname, '../frontend')));
app.get('/', (req, res) => res.redirect('/assignment8/frontend/'));
app.get('/api/v1/health', (req, res) => {
  res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({
    status: mongoose.connection.readyState === 1 ? 'ok' : 'starting',
  });
});

// Các route còn lại được bổ sung ở các mốc backend tiếp theo.
app.use('/api/v1', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/roles', roleRoutes);
app.use('/api/v1/permissions', permissionRoutes);
app.use((req, res) => {
  fail(res, 404, 'ENDPOINT_NOT_FOUND', `Không có endpoint ${req.method} ${req.path}.`);
});
app.use(errorHandler);

async function start() {
  if (!process.env.MONGODB_URI) {
    throw new Error('Thiếu MONGODB_URI. Hãy tạo assignment8/backend/.env từ .env.example.');
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET cần có ít nhất 32 ký tự ngẫu nhiên.');
  }

  await mongoose.connect(process.env.MONGODB_URI);
  app.listen(port, () => {
    console.log(`RBAC API đang chạy tại http://localhost:${port}`);
  });
}

start().catch(async (err) => {
  console.error(`Không khởi động được backend: ${err.message}`);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});

async function shutdown(signal) {
  console.log(`Nhận ${signal}; đang đóng kết nối MongoDB.`);
  await mongoose.disconnect();
  process.exit(0);
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
