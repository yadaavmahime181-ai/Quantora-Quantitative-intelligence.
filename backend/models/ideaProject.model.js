import { DataTypes, Model } from "sequelize";
import { sequelize } from "../config/db.js";

/**
 * IdeaProject — a saved New Business / New Project feasibility analysis.
 * Inputs are what the founder entered; result is the engine report.
 */
class IdeaProject extends Model { }

IdeaProject.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.TEXT, allowNull: false },
    businessType: { type: DataTypes.TEXT, allowNull: true },
    location: { type: DataTypes.TEXT, allowNull: true },
    score: { type: DataTypes.INTEGER, allowNull: true },
    verdict: { type: DataTypes.TEXT, allowNull: true },
    inputs: { type: DataTypes.JSONB, allowNull: false },
    result: { type: DataTypes.JSONB, allowNull: true },
  },
  {
    sequelize,
    modelName: "IdeaProject",
    tableName: "idea_projects",
    timestamps: true,
    indexes: [{ fields: ["userId", "createdAt"] }],
  }
);

export default IdeaProject;
