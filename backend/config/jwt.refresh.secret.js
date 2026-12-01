const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "dev_refresh_secret_change_this";

if (!process.env.JWT_REFRESH_SECRET && process.env.NODE_ENV === "production") {
  console.warn("WARNING: JWT_REFRESH_SECRET is not set. Set it in production.");
}

export default JWT_REFRESH_SECRET;
