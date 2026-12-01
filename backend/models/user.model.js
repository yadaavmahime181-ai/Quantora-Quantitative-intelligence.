import { DataTypes, Model } from "sequelize";
import { sequelize } from "../config/db.js";

class User extends Model { }

User.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    name: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    email: {
      type: DataTypes.TEXT,
      allowNull: false,
      unique: true,
    },
    password: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    role: {
      type: DataTypes.ENUM("user", "admin"),
      allowNull: false,
      defaultValue: "user",
    },
    isVerified: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    subscriptionType: {
      type: DataTypes.ENUM("Free", "Pro", "Enterprise"),
      allowNull: false,
      defaultValue: "Free",
    },
    phone: { type: DataTypes.TEXT, allowNull: true },
    company: { type: DataTypes.TEXT, allowNull: true },
    website: { type: DataTypes.TEXT, allowNull: true },
    bio: { type: DataTypes.TEXT, allowNull: true },
    timezone: { type: DataTypes.TEXT, allowNull: true },
    // Password reset: only a SHA-256 hash of the emailed token is stored
    resetTokenHash: { type: DataTypes.TEXT, allowNull: true },
    resetTokenExpires: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    modelName: "User",
    tableName: "users",
    timestamps: true,
  }
);

export default User;