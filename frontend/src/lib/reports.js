/** Report types built from a business's analysis (sections render in this order). */
export const REPORTS = [
  { key: "business", title: "Business performance report", desc: "Summary, health score, sales, products, customers, risks, action plan and forecast — everything in one document.", sections: ["Overview", "Health", "Sales", "Products", "Customers", "Risks", "Actions", "Insights", "Forecast", "DataNotes"] },
  { key: "risk", title: "Risk & action plan report", desc: "Every risk found in your data with evidence, plus the prioritised steps to address them.", sections: ["Overview", "Risks", "Actions"] },
  { key: "customers", title: "Customer report", desc: "Customer segments (RFM), repeat rate, inactive customers and what to do for each group.", sections: ["Overview", "Customers"] },
  { key: "analytics", title: "Data analytics report", desc: "Data quality, KPIs, category and product performance, and the revenue forecast.", sections: ["DataNotes", "Overview", "Sales", "Products", "Forecast", "Insights"] },
  { key: "checkup", title: "Business check-up report", desc: "The existing-business analysis modules: revenue, retention, marketing, products, operations, financial health and advice.", sections: ["Overview", "CheckUp"] },
];
