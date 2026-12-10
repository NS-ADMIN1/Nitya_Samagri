// src/config/database.ts
//
// Replaces config/prisma.ts (never existed) — this is now the single
// Mongoose connection used across the app. Route files should
// `import { connectDatabase } from "../../config/database"` at boot and
// then pull models from `../../database/models/*` directly (Mongoose
// models are usable as soon as mongoose.connect() resolves).

import mongoose from "mongoose";
import { env } from "./env";
import { logger } from "../utils/logger";

mongoose.set("strictQuery", true);

/**
 * True when the connected MongoDB can run transactions: a replica set
 * (even a one-member one) or a sharded cluster. A plain single server
 * cannot, and placing an order, cancelling one and recording a payment or
 * refund all use transactions.
 */
export async function supportsTransactions(): Promise<boolean> {
  const db = mongoose.connection.db;
  if (!db) return false;
  const hello = await db.admin().command({ hello: 1 });
  return Boolean(hello.setName) || hello.msg === "isdbgrid";
}

export const NOT_A_REPLICA_SET =
  "MongoDB is running as a plain single server, not a replica set — checkout, order cancellation, " +
  "payment confirmation and refunds will all fail. Start MongoDB as a replica set " +
  "(devops/docker/docker-compose.dev.yml does this).";

export async function connectDatabase(): Promise<typeof mongoose> {
  mongoose.connection.on("connected", () => logger.info("MongoDB connected"));
  mongoose.connection.on("error", (err) => logger.error("MongoDB connection error", { err }));
  mongoose.connection.on("disconnected", () => logger.warn("MongoDB disconnected"));

  await mongoose.connect(env.MONGO_URI);

  // Said loudly at start-up, so it is found before a customer's checkout fails.
  // The API still starts: browsing the shop does not need transactions.
  try {
    if (!(await supportsTransactions())) logger.error(NOT_A_REPLICA_SET);
  } catch (err) {
    logger.warn("Could not check whether MongoDB is a replica set", { err });
  }

  return mongoose;
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}

export { mongoose };
