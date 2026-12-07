# ADR-011: Crossfilter excludes a column's own filter

- **Status:** Accepted
- **Context:** TDD section 9 says a filtered card keeps showing its full distribution, with the selected part highlighted. If a card applied its own filter, clicking a bar would collapse the chart to one bar, and the user could not pick another value.
- **Decision:** When stats are recomputed, each column uses every filter clause except its own (`buildWhere(filter, excludeColumn)`). Columns that share the same effective `WHERE` clause are batched together. Histogram bins are fixed from the unfiltered data, so bars stay comparable. The KPIs and the summary use all clauses. The quality checklist stays on the full dataset and says so.
- **Consequences:** This matches common crossfilter behaviour, as in dc.js and Power BI. A filtered card's insight sentence describes the distribution without its own filter. The filtered row count is shown in the filter bar and the KPIs.
