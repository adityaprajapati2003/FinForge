const demoDb = db.getSiblingDB(process.env.MONGO_INITDB_DATABASE || "fundability");
demoDb.market_series.insertMany([
  {
    series_id: "demo-index",
    period: "demo-point-1",
    value: 17,
    source: "development fixture generator",
    provenance: "synthetic data, not real-world performance",
  },
  {
    series_id: "demo-index",
    period: "demo-point-2",
    value: 24,
    source: "development fixture generator",
    provenance: "synthetic data, not real-world performance",
  },
]);
