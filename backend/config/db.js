import { Sequelize } from "sequelize";

// ── Sequelize instance (PostgreSQL) ──────────────────────────────────────────
const sequelize = new Sequelize(
  process.env.DB_NAME || "quantora",
  process.env.DB_USER || "postgres",
  process.env.DB_PASSWORD || "",
  {
    host: process.env.DB_HOST || "localhost",
    port: parseInt(process.env.DB_PORT || "5432", 10),
    dialect: "postgres",
    logging: process.env.DB_LOGGING === "true" ? console.log : false,
    pool: {
      max: 10,
      min: 0,
      acquire: 30000,
      idle: 10000,
    },
    dialectOptions: {
      // SSL only needed for remote hosts; disabled for localhost
      ...(process.env.DB_SSL === "true" ||
        (process.env.DB_SSL !== "false" && process.env.DB_HOST && !["localhost", "127.0.0.1", "postgres"].includes(process.env.DB_HOST))
        ? { ssl: { require: true, rejectUnauthorized: false } }
        : {}),
    },
  }
);

// ── connectDB — authenticate + sync all models ───────────────────────────────
const connectDB = async () => {
  try {
    await sequelize.authenticate();
    console.log("[Quantora] ✅ PostgreSQL connected successfully.");

    // Import associations so FK constraints are registered before sync
    await import("./associations.js");

    // alter:true → create missing tables / columns; never drops data
    await sequelize.sync({ alter: true });
    console.log("[Quantora] ✅ All tables synced with PostgreSQL.");
  } catch (error) {
    console.error("[Quantora] ❌ PostgreSQL connection failed:", error.message);
    process.exit(1);
  }
};

export { sequelize };
export default connectDB;