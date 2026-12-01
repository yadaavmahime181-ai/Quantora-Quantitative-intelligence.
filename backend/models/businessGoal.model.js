import { DataTypes, Model } from "sequelize";
import { sequelize } from "../config/db.js";

/**
 * BusinessGoal — a target the owner sets for one measurable metric
 * (e.g. monthly revenue ₹5L by 31 Mar). Progress is computed from the
 * business's latest analysis, never typed in by hand.
 */
class BusinessGoal extends Model { }

export const GOAL_METRICS = ["monthly_revenue", "gross_margin_pct", "customers", "repeat_rate_pct", "avg_order_value", "health_score"];

BusinessGoal.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    businessId: { type: DataTypes.INTEGER, allowNull: false },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    metric: { type: DataTypes.STRING(40), allowNull: false, validate: { isIn: [GOAL_METRICS] } },
    target: { type: DataTypes.DOUBLE, allowNull: false },
    baseline: { type: DataTypes.DOUBLE, allowNull: true },   // value when the goal was set
    deadline: { type: DataTypes.DATEONLY, allowNull: true },
    note: { type: DataTypes.TEXT, allowNull: true },
  },
  {
    sequelize,
    modelName: "BusinessGoal",
    tableName: "business_goals",
    timestamps: true,
    indexes: [{ fields: ["businessId", "userId"] }],
  }
);

export default BusinessGoal;
