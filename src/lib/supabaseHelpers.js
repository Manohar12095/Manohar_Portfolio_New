/**
 * Unlimited Supabase Row Fetcher (Paginated)
 * Fetches ALL matching rows from a table without hitting Supabase's default 1,000-row API cap
 * or any artificial .limit(50) / .limit(100) caps.
 */
export async function fetchAllRows(
  supabase,
  table,
  { select = "*", orderBy = null, ascending = false, eqFilters = [], pageSize = 1000 } = {}
) {
  if (!supabase) return { data: [], error: null };

  const allRows = [];
  let from = 0;

  while (true) {
    let query = supabase.from(table).select(select);
    for (const [col, val] of eqFilters) {
      query = query.eq(col, val);
    }
    if (orderBy) {
      query = query.order(orderBy, { ascending });
    }
    query = query.range(from, from + pageSize - 1);

    const { data, error } = await query;
    if (error) {
      return { data: allRows.length > 0 ? allRows : null, error };
    }
    if (!data || data.length === 0) break;

    allRows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return { data: allRows, error: null };
}
