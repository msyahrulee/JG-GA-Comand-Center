/**
 * JG-GA Holding Command Center — Master Units & Clean Initial State (v2.2)
 *
 * Strictly contains ZERO fictitious operational data.
 * Only preserves the 27 PT Jhonlin Group Business Units + 8 Private Departments
 * so Syahrul can immediately begin real data entry or Excel/CSV imports.
 */

export function buildSeedUnits() {
  const now = new Date().toISOString();
  const base = [
    // 27 Business Units
    { id: 'unit_jgh', code: 'JGH', name: 'PT Jhonlin Group (Holding)', category: 'Holding' },
    { id: 'unit_jb', code: 'JB', name: 'PT Jhonlin Baratama', category: 'Mining & Energy' },
    { id: 'unit_jmt', code: 'JMT', name: 'PT Jhonlin Marine Trans', category: 'Marine & Aviation' },
    { id: 'unit_jat', code: 'JAT', name: 'PT Jhonlin Air Transport', category: 'Marine & Aviation' },
    { id: 'unit_jar', code: 'JAR', name: 'PT Jhonlin Agro Raya Tbk', category: 'Agro & Plantation' },
    { id: 'unit_jam', code: 'JAM', name: 'PT Jhonlin Agromandiri', category: 'Agro & Plantation' },
    { id: 'unit_jss', code: 'JSS', name: 'PT Jhonlin Security Services', category: 'Infrastructure & Services' },
    { id: 'unit_jbm', code: 'JBM', name: 'PT Jhonlin Batu Mandiri', category: 'Mining & Energy' },
    { id: 'unit_je', code: 'JE', name: 'PT Jhonlin Energi', category: 'Mining & Energy' },
    { id: 'unit_dsp', code: 'DSP', name: 'PT Dua Samudera Perkasa', category: 'Marine & Aviation' },
    { id: 'unit_kam', code: 'KAM', name: 'PT Kodeco Agrojaya Mandiri', category: 'Agro & Plantation' },
    { id: 'unit_eas', code: 'EAS', name: 'PT Eshan Agro Sentosa', category: 'Agro & Plantation' },
    { id: 'unit_pgt', code: 'PGT', name: 'PT Pradiksi Gunatama Tbk', category: 'Agro & Plantation' },
    { id: 'unit_jl', code: 'JL', name: 'PT Jhonlin Lestari', category: 'Infrastructure & Services' },
    { id: 'unit_jsb', code: 'JSB', name: 'PT Jhonlin Sasangga Banua', category: 'Marine & Aviation' },
    { id: 'unit_ji', code: 'JI', name: 'PT Jhonlin Infrastruktur', category: 'Infrastructure & Services' },
    { id: 'unit_jt', code: 'JT', name: 'PT Jhonlin Telecom', category: 'Infrastructure & Services' },
    { id: 'unit_jm', code: 'JM', name: 'PT Jhonlin Medica', category: 'Infrastructure & Services' },
    { id: 'unit_jp', code: 'JP', name: 'PT Jhonlin Property', category: 'Infrastructure & Services' },
    { id: 'unit_jpt', code: 'JPT', name: 'PT Jhonlin Port Terminal', category: 'Marine & Aviation' },
    { id: 'unit_jpl', code: 'JPL', name: 'PT Jhonlin Plantation', category: 'Agro & Plantation' },
    { id: 'unit_jtr', code: 'JTR', name: 'PT Jhonlin Trading', category: 'Holding' },
    { id: 'unit_jhe', code: 'JHE', name: 'PT Jhonlin Heavy Equipment', category: 'Mining & Energy' },
    { id: 'unit_jcs', code: 'JCS', name: 'PT Jhonlin Catering Services', category: 'Infrastructure & Services' },
    { id: 'unit_jas', code: 'JAS', name: 'PT Jhonlin Aviation Services', category: 'Marine & Aviation' },
    { id: 'unit_jms', code: 'JMS', name: 'PT Jhonlin Mining Support', category: 'Mining & Energy' },
    { id: 'unit_jn', code: 'JN', name: 'PT Jhonlin Nusantara', category: 'Holding' },
    // 8 Private Departments
    { id: 'dept_pgn', code: 'PRV-GRD', name: 'Private Garden & Nursery', category: 'Private Department' },
    { id: 'dept_pdh', code: 'PRV-DIN', name: 'Private Dining Hall', category: 'Private Department' },
    { id: 'dept_rpl', code: 'PRV-PLJ', name: 'Rumah Plajau Operations', category: 'Private Department' },
    { id: 'dept_rbj', code: 'PRV-BNJ', name: 'Rumah Banjar Operations', category: 'Private Department' },
    { id: 'dept_hgr', code: 'PRV-HGR', name: 'Hanggar & Aviation Support', category: 'Private Department' },
    { id: 'dept_lt7', code: 'PRV-LT7', name: 'Lantai 7 Executive Office', category: 'Private Department' },
    { id: 'dept_sec', code: 'PRV-PRT', name: 'Private Protocol & Security', category: 'Private Department' },
    { id: 'dept_flt', code: 'PRV-DRV', name: 'Private Chauffeur & Fleet Pool', category: 'Private Department' }
  ];

  return base.map((u) => ({
    ...u,
    is_active: true,
    created_by: 'Syahrul',
    updated_by: 'Syahrul',
    updated_at: now
  }));
}

export function buildSeedData() {
  return {
    units: buildSeedUnits(),
    documents: [],
    fleet: [],
    fleet_maintenance: [],
    payment_plans: [],
    stock_opname: [],
    tasks: [],
    activity_log: []
  };
}

/**
 * Checks whether a record ID belongs to legacy fictitious seed data from v1.0/v2.0.
 */
export function isLegacySeedId(id) {
  return /^(doc|flt|mnt|pp|opn|tsk|act)_seed_/.test(String(id || ''));
}
