import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '8080', 10),
  l1Capacity: parseInt(process.env.L1_CAPACITY || '100', 10),
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379'
};
