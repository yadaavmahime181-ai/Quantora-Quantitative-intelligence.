/**
 * businessKpi.model.js
 * ─────────────────────────────────────────────────────────────────────────────
 * One row per successful ML analysis run. Stores the headline metrics as real
 * columns (not just JSONB) so dashboards, reports and queries can read them
 * directly. Latest row per business = current KPI snapshot; full history is
 * preserved for trend-over-time analysis.
 */
import { DataTypes, Model } from "sequelize";
import { sequelize } from "../config/db.js";

class BusinessKpi extends Model {}

BusinessKpi.init(
  {
    id: {
      type:          DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey:    true,
    },
    businessId: { type: DataTypes.INTEGER, allowNull: false },
    userId:     { type: DataTypes.INTEGER, allowNull: false },
    uploadId:   { type: DataTypes.INTEGER, allowNull: true },

    // ── Core financials ────────────────────────────────────────────────────
    revenue:        { type: DataTypes.DECIMAL(18, 2), allowNull: true },
    cogs:           { type: DataTypes.DECIMAL(18, 2), allowNull: true },
    grossProfit:    { type: DataTypes.DECIMAL(18, 2), allowNull: true },
    netProfit:      { type: DataTypes.DECIMAL(18, 2), allowNull: true },
    profitMarginPct:{ type: DataTypes.DECIMAL(8, 4),  allowNull: true },

    // ── Volume ─────────────────────────────────────────────────────────────
    totalOrders:    { type: DataTypes.INTEGER, allowNull: true },
    avgOrderValue:  { type: DataTypes.DECIMAL(14, 2), allowNull: true },
    totalQuantity:  { type: DataTypes.INTEGER, allowNull: true },

    // ── Customers ──────────────────────────────────────────────────────────
    identifiedCustomers:     { type: DataTypes.INTEGER, allowNull: true },
    walkInOrders:            { type: DataTypes.INTEGER, allowNull: true },
    repeatCustomerRatePct:   { type: DataTypes.DECIMAL(8, 4), allowNull: true },
    churnRate:               { type: DataTypes.DECIMAL(8, 4), allowNull: true }, // null until a churn model exists

    // ── Operations ─────────────────────────────────────────────────────────
    peakHour:       { type: DataTypes.TEXT,   allowNull: true },  // "19:00"
    peakHourOrders: { type: DataTypes.INTEGER, allowNull: true },
    bestSeller:     { type: DataTypes.TEXT,   allowNull: true },
    topCategory:    { type: DataTypes.TEXT,   allowNull: true },

    // ── Quality / risk ─────────────────────────────────────────────────────
    anomalyCount:   { type: DataTypes.INTEGER, allowNull: true },
    anomalyPct:     { type: DataTypes.DECIMAL(8, 4), allowNull: true },
    healthScore:    { type: DataTypes.INTEGER, allowNull: true }, // 0–100 composite

    // ── Forecast head ──────────────────────────────────────────────────────
    nextForecastRevenue: { type: DataTypes.DECIMAL(18, 2), allowNull: true },
    nextForecastPeriod:  { type: DataTypes.TEXT, allowNull: true },

    // ── Coverage ───────────────────────────────────────────────────────────
    recordsCount: { type: DataTypes.INTEGER, allowNull: true },
    periodStart:  { type: DataTypes.DATEONLY, allowNull: true },
    periodEnd:    { type: DataTypes.DATEONLY, allowNull: true },
    processedAt:  { type: DataTypes.DATE, allowNull: false },
  },
  {
    sequelize,
    modelName: "BusinessKpi",
    tableName: "business_kpis",
    timestamps: true,
  }
);

export default BusinessKpi;
