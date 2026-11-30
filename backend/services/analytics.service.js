/**
 * analytics.service.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Central analytics calculation layer for existing businesses.
 *
 * Every dashboard/metrics endpoint MUST consume this service so revenue,
 * orders, customers, profit and growth are computed identically everywhere.
 *
 * Data source priority:
 *   1. business_records  — normalized rows accumulated from CSV/Excel uploads
 *   2. legacy tables     — Sale / Customer / FinancialHistory (older flows)
 *
 * Definitions (kept consistent with the Python ML pipeline):
 *   order        → COUNT(DISTINCT orderId); rows without orderId count as
 *                  one order each via dedupeKey
 *   revenue      → SUM(sales) over line items
 *   gross profit → SUM(profit)  (uploaded gross_profit column)
 *   net profit   → gross profit − operating expenses − marketing spend
 *   customers    → distinct customerId, excluding null and '%walk%' ids
 *   walk-ins     → orders whose customerId contains "walk" (WALK_IN etc.)
 *   repeat       → identified customers with > 1 distinct order
 *   churn        → identified customers inactive for CHURN_WINDOW_DAYS,
 *                  computed only when the data span covers the window
 *   growth       → last-30-days vs previous-30-days revenue, both anchored
 *                  to the last transaction date (never vs "today")
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { Op, fn, col, literal, QueryTypes } from "sequelize";
import BusinessRecord from "../models/businessRecord.model.js";

export const CHURN_WINDOW_DAYS = 90;
const GROWTH_WINDOW_DAYS = 30;

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const r2 = (v) => Math.round(v * 100) / 100;

// Unique-order expression: real orderId when present, else the row's dedupeKey
const ORDER_KEY_EXPR = `COALESCE(NULLIF("orderId", ''), "dedupeKey")`;
const COUNT_ORDERS = literal(`COUNT(DISTINCT ${ORDER_KEY_EXPR})`);

const WALKIN = { [Op.iLike]: "%walk%" };
const IDENTIFIED = {
  [Op.and]: [{ [Op.ne]: null }, { [Op.notILike]: "%walk%" }],
};

const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const toDateOnly = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

/**
 * Compute analytics from accumulated business_records.
 * Returns null when the business has no stored records.
 * `range` optionally restricts orderDate (ISO yyyy-mm-dd bounds).
 */
export async function getRecordAnalytics({ businessId, userId, range = null }) {
  const baseWhere = { businessId, userId };
  const inRange = range?.startDate || range?.endDate
    ? {
      orderDate: {
        ...(range.startDate ? { [Op.gte]: range.startDate } : {}),
        ...(range.endDate ? { [Op.lte]: range.endDate } : {}),
      },
    }
    : {};
  const where = { ...baseWhere, ...inRange };

  const hasRecords = await BusinessRecord.count({ where: baseWhere });
  if (!hasRecords) return null;

  // ── Headline aggregates ──────────────────────────────────────────────────
  const [agg] = await BusinessRecord.findAll({
    where,
    attributes: [
      [fn("COALESCE", fn("SUM", col("sales")), 0), "revenue"],
      [fn("COALESCE", fn("SUM", col("cost")), 0), "cogs"],
      [fn("COALESCE", fn("SUM", col("profit")), 0), "grossProfit"],
      [fn("COALESCE", fn("SUM", col("quantity")), 0), "quantity"],
      [COUNT_ORDERS, "orders"],
      [fn("MIN", col("orderDate")), "firstDate"],
      [fn("MAX", col("orderDate")), "lastDate"],
    ],
    raw: true,
  });

  const revenue = num(agg?.revenue);
  const cogs = num(agg?.cogs);
  const grossProfit = num(agg?.grossProfit);
  const totalOrders = Number(agg?.orders ?? 0);
  const avgOrderValue = totalOrders ? r2(revenue / totalOrders) : null;
  const profitMarginPct = revenue ? r2((grossProfit / revenue) * 100) : null;

  const firstDate = agg?.firstDate ? new Date(agg.firstDate) : null;
  const lastDate = agg?.lastDate ? new Date(agg.lastDate) : null;
  const spanDays = firstDate && lastDate ? (lastDate - firstDate) / 86400000 : 0;

  // ── Customers (definitions match Module_10 customer_analytics) ───────────
  const identifiedCustomers = await BusinessRecord.count({
    where: { ...where, customerId: IDENTIFIED },
    distinct: true,
    col: "customerId",
  });
  const walkInCustomers = await BusinessRecord.count({
    where: { ...where, customerId: WALKIN },
    distinct: true,
    col: "customerId",
  });
  const dateConds = [];
  const dateRepl = {};
  if (range?.startDate) { dateConds.push(`"orderDate" >= :dStart`); dateRepl.dStart = range.startDate; }
  if (range?.endDate) { dateConds.push(`"orderDate" <= :dEnd`); dateRepl.dEnd = range.endDate; }
  const dateSql = dateConds.length ? ` AND ${dateConds.join(" AND ")}` : "";

  const walkInOrderRows = await BusinessRecord.sequelize.query(
    `SELECT COUNT(DISTINCT COALESCE(NULLIF("orderId", ''), "dedupeKey"))::int AS c
     FROM business_records
     WHERE "businessId" = :businessId AND "userId" = :userId
       AND "customerId" ILIKE '%walk%'${dateSql}`,
    {
      replacements: { businessId, userId, ...dateRepl },
      type: QueryTypes.SELECT,
    }
  );
  const walkInOrders = walkInOrderRows?.[0]?.c ?? 0;
  const totalCustomerIds = identifiedCustomers + walkInCustomers;

  // Repeat customers: identified customers with >1 distinct order
  let repeatCustomers = 0;
  if (identifiedCustomers > 0) {
    const rows = await BusinessRecord.sequelize.query(
      `SELECT COUNT(*)::int AS c FROM (
         SELECT "customerId"
         FROM business_records
         WHERE "businessId" = :businessId AND "userId" = :userId
           AND "customerId" IS NOT NULL
           AND "customerId" NOT ILIKE '%walk%'${dateSql}
         GROUP BY "customerId"
         HAVING COUNT(DISTINCT COALESCE(NULLIF("orderId", ''), "dedupeKey")) > 1
       ) t`,
      { replacements: { businessId, userId, ...dateRepl }, type: QueryTypes.SELECT }
    );
    repeatCustomers = Number(rows?.[0]?.c ?? 0);
  }
  const repeatCustomerRatePct = identifiedCustomers
    ? r2((repeatCustomers / identifiedCustomers) * 100)
    : null;

  // ── Churn: only with enough history for the defined window ───────────────
  let churnRate = null;
  let churnedCustomers = null;
  const churnWindowDays = CHURN_WINDOW_DAYS;
  if (lastDate && spanDays >= churnWindowDays && identifiedCustomers > 0) {
    const cutoff = toDateOnly(addDays(lastDate, -churnWindowDays));
    const rows = await BusinessRecord.sequelize.query(
      `SELECT COUNT(*)::int AS c FROM (
         SELECT "customerId"
         FROM business_records
         WHERE "businessId" = :businessId AND "userId" = :userId
           AND "customerId" IS NOT NULL
           AND "customerId" NOT ILIKE '%walk%'${dateSql}
         GROUP BY "customerId"
         HAVING MAX("orderDate") < :cutoff
       ) t`,
      { replacements: { businessId, userId, cutoff, ...dateRepl }, type: QueryTypes.SELECT }
    );
    churnedCustomers = Number(rows?.[0]?.c ?? 0);
    churnRate = r2((churnedCustomers / identifiedCustomers) * 100);
  }

  // ── Growth: last-30d vs previous-30d, anchored to last transaction ───────
  let revenueGrowthRate = null;
  let last30 = null, prev30 = null;
  if (lastDate && spanDays >= GROWTH_WINDOW_DAYS * 2 - 5) {
    const w = { ...baseWhere };
    const bounds = [
      [addDays(lastDate, -(GROWTH_WINDOW_DAYS * 2 - 1)), addDays(lastDate, -GROWTH_WINDOW_DAYS)], // prev30
      [addDays(lastDate, -(GROWTH_WINDOW_DAYS - 1)), lastDate],                                  // last30
    ];
    const sums = await Promise.all(
      bounds.map(([s, e]) =>
        BusinessRecord.sum("sales", {
          where: { ...w, orderDate: { [Op.between]: [toDateOnly(s), toDateOnly(e)] } },
        })
      )
    );
    prev30 = num(sums[0]);
    last30 = num(sums[1]);
    if (prev30 > 0) revenueGrowthRate = r2(((last30 - prev30) / prev30) * 100);
  }

  // ── Monthly series (complete + partial flag on the final month) ──────────
  const monthlyRows = await BusinessRecord.findAll({
    where,
    attributes: [
      [fn("DATE_TRUNC", "month", col("orderDate")), "month"],
      [fn("COALESCE", fn("SUM", col("sales")), 0), "revenue"],
      [fn("COALESCE", fn("SUM", col("profit")), 0), "grossProfit"],
      [COUNT_ORDERS, "orders"],
    ],
    group: [fn("DATE_TRUNC", "month", col("orderDate"))],
    order: [[fn("DATE_TRUNC", "month", col("orderDate")), "ASC"]],
    raw: true,
  });

  const monthly = monthlyRows.map((r) => {
    const mStart = new Date(r.month);
    const mEnd = new Date(mStart.getFullYear(), mStart.getMonth() + 1, 0);
    const partial = !!lastDate && mStart.getMonth() === lastDate.getMonth()
      && mStart.getFullYear() === lastDate.getFullYear()
      && lastDate < mEnd;
    return {
      month: mStart.toISOString().slice(0, 7),
      revenue: r2(num(r.revenue)),
      grossProfit: r2(num(r.grossProfit)),
      orders: Number(r.orders),
      partial,
    };
  });

  // ── Currency: business profile first, then dominant value in the data ────
  const curRows = await BusinessRecord.sequelize.query(
    `SELECT "currency" AS c, COUNT(*)::int AS n
     FROM business_records
     WHERE "businessId" = :businessId AND "userId" = :userId
       AND "currency" IS NOT NULL AND "currency" <> ''
     GROUP BY "currency" ORDER BY n DESC LIMIT 1`,
    { replacements: { businessId, userId, ...dateRepl }, type: QueryTypes.SELECT }
  );
  const dataCurrency = curRows?.[0]?.c || null;

  return {
    hasData: true,
    dataSource: "business_records",
    currency: dataCurrency,
    periodStart: toDateOnly(firstDate),
    periodEnd: toDateOnly(lastDate),
    spanDays: Math.round(spanDays),
    revenue: r2(revenue),
    cogs: r2(cogs),
    grossProfit: r2(grossProfit),
    netProfit: null, // filled by caller (expenses subtracted there)
    profitMarginPct,
    totalOrders,
    avgOrderValue,
    totalQuantity: num(agg?.quantity),
    identifiedCustomers,
    walkInCustomers,
    walkInOrders: Number(walkInOrders ?? 0),
    totalCustomerIds,
    repeatCustomers,
    repeatCustomerRatePct,
    churnRate,
    churnedCustomers,
    churnWindowDays: churnRate != null ? churnWindowDays : null,
    revenueGrowthRate,
    growthWindow: { last30, prev30 },
    monthly,
    rangeApplied: !!(range?.startDate || range?.endDate),
  };
}
