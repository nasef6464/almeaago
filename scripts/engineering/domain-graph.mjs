// Domain-level coupling, not Go package import cycles. Build-tag variants are
// deliberately combined so supported variants share a single dependency policy.
export function domainGraph(entries, prefix) {
  const domain = (path) => /^internal\/([^/]+)\//.exec(path)?.[1];
  const adjacency = new Map();
  const ensure = (name) => {
    if (!adjacency.has(name)) adjacency.set(name, new Set());
    return adjacency.get(name);
  };
  for (const [file, imports] of entries) {
    const from = domain(file);
    if (!from) continue;
    const edges = ensure(from);
    for (const path of imports) {
      if (!path.startsWith(prefix)) continue;
      const target = path.slice(prefix.length);
      const to = /^internal\/([^/]+)(?:\/|$)/.exec(target)?.[1];
      if (!to || to === from) continue;
      edges.add(to);
      ensure(to);
    }
  }
  const names = [...adjacency.keys()].sort();
  const graph = Object.fromEntries(names.map(name => [name, [...adjacency.get(name)].sort()]));
  const visited = new Set();
  const order = [];
  function visit(name) {
    if (visited.has(name)) return;
    visited.add(name);
    for (const next of graph[name]) visit(next);
    order.push(name);
  }
  for (const name of names) visit(name);
  const reverse = new Map(names.map(name => [name, []]));
  for (const name of names) for (const next of graph[name]) reverse.get(next).push(name);
  visited.clear();
  const cycles = [];
  function collect(name, component) {
    if (visited.has(name)) return;
    visited.add(name);
    component.push(name);
    for (const next of reverse.get(name)) collect(next, component);
  }
  for (const name of order.reverse()) {
    const component = [];
    collect(name, component);
    if (component.length > 1) cycles.push(component.sort());
  }
  cycles.sort((a, b) => a[0].localeCompare(b[0], 'en'));
  return { domains: names.length, edges: names.reduce((sum, name) => sum + graph[name].length, 0), graph, cycles };
}
