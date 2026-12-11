import { query, withTransaction } from './db.js';
import { ATS_LIBRARY_VERSION, atsRuleSets, jobCategories, jobRoles } from './ats-library.js';

let current = { version: ATS_LIBRARY_VERSION, categories: jobCategories, roles: jobRoles, ruleSets: atsRuleSets, source: 'builtin' };

function mapLibrary(categories, roles, rules) {
  return {
    version: ATS_LIBRARY_VERSION,
    categories: categories.map((row) => ({ id: row.id, name: row.name, description: row.description, commonKeywords: row.common_keywords, enabled: row.enabled, sortOrder: row.sort_order ?? 0 })),
    roles: roles.map((row) => ({ id: row.id, categoryId: row.category_id, name: row.name, description: row.description, aliases: row.aliases, keywords: row.keywords, enabled: row.enabled, sortOrder: row.sort_order ?? 0 })),
    ruleSets: Object.fromEntries(rules.map((row) => [row.category_id, { id: row.id, dimensions: row.dimensions, impactPatterns: row.impact_patterns }])),
    source: 'database',
  };
}

export function getCurrentAtsLibrary() { return current; }

export async function initializeAtsLibrary() {
  await withTransaction(async (client) => {
    for (const category of jobCategories) {
      await client.query(
        `insert into job_categories (id, name, description, common_keywords)
         values ($1,$2,$3,$4) on conflict (id) do nothing`,
        [category.id, category.name, category.description, JSON.stringify(category.commonKeywords)],
      );
    }
    for (const role of jobRoles) {
      await client.query(
        `insert into job_roles (id, category_id, name, description, aliases, keywords)
         values ($1,$2,$3,$4,$5,$6) on conflict (id) do nothing`,
        [role.id, role.categoryId, role.name, role.description || '', JSON.stringify(role.aliases), JSON.stringify(role.keywords)],
      );
    }
    for (const [categoryId, rules] of Object.entries(atsRuleSets)) {
      await client.query(
        `insert into ats_rule_sets (id, category_id, dimensions, impact_patterns)
         values ($1,$2,$3,$4) on conflict (id) do nothing`,
        [rules.id, categoryId, JSON.stringify(rules.dimensions), JSON.stringify(rules.impactPatterns)],
      );
    }
  });
  return refreshAtsLibrary();
}

export async function refreshAtsLibrary() {
  const [categories, roles, rules] = await Promise.all([
    query('select id, name, description, common_keywords, enabled from job_categories where enabled = true order by sort_order, name'),
    query('select id, category_id, name, description, aliases, keywords, enabled from job_roles where enabled = true order by category_id, sort_order, name'),
    query('select id, category_id, dimensions, impact_patterns from ats_rule_sets where enabled = true order by category_id'),
  ]);
  if (categories.rowCount && roles.rowCount && rules.rowCount) current = mapLibrary(categories.rows, roles.rows, rules.rows);
  return current;
}

export async function listAdminAtsLibrary() {
  const [categories, roles, rules] = await Promise.all([
    query('select id, name, description, common_keywords, enabled, sort_order, created_at, updated_at from job_categories order by sort_order, name'),
    query('select id, category_id, name, description, aliases, keywords, enabled, sort_order, created_at, updated_at from job_roles order by category_id, sort_order, name'),
    query('select id, category_id, dimensions, impact_patterns, enabled, created_at, updated_at from ats_rule_sets order by category_id'),
  ]);
  return mapLibrary(categories.rows, roles.rows, rules.rows);
}

export async function saveCategory(input, client = { query }, refresh = true) {
  await client.query(
    `insert into job_categories (id, name, description, common_keywords, enabled, sort_order)
     values ($1,$2,$3,$4,$5,$6)
     on conflict (id) do update set name=excluded.name, description=excluded.description,
       common_keywords=excluded.common_keywords, enabled=excluded.enabled, sort_order=excluded.sort_order, updated_at=now()`,
    [input.id, input.name, input.description, JSON.stringify(input.commonKeywords), input.enabled, input.sortOrder],
  );
  return refresh ? refreshAtsLibrary() : null;
}

export async function saveRole(input, client = { query }, refresh = true) {
  await client.query(
    `insert into job_roles (id, category_id, name, description, aliases, keywords, enabled, sort_order)
     values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (id) do update set category_id=excluded.category_id, name=excluded.name,
       description=excluded.description, aliases=excluded.aliases, keywords=excluded.keywords,
       enabled=excluded.enabled, sort_order=excluded.sort_order, updated_at=now()`,
    [input.id, input.categoryId, input.name, input.description, JSON.stringify(input.aliases), JSON.stringify(input.keywords), input.enabled, input.sortOrder],
  );
  return refresh ? refreshAtsLibrary() : null;
}

export async function saveRuleSet(input, client = { query }, refresh = true) {
  await client.query(
    `insert into ats_rule_sets (id, category_id, dimensions, impact_patterns, enabled)
     values ($1,$2,$3,$4,$5)
     on conflict (id) do update set category_id=excluded.category_id, dimensions=excluded.dimensions,
       impact_patterns=excluded.impact_patterns, enabled=excluded.enabled, updated_at=now()`,
    [input.id, input.categoryId, JSON.stringify(input.dimensions), JSON.stringify(input.impactPatterns), input.enabled],
  );
  return refresh ? refreshAtsLibrary() : null;
}
