/**
 * JG-GA Holding Command Center — Master Units & Initial Seed Data
 * Separated from storage engine to keep storage.js lean and focused.
 * Includes 27 PT Jhonlin Group Business Units + 8 Private Departments.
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
  const now = new Date().toISOString();
  const units = buildSeedUnits();

  const documents = [
    {
      id: 'doc_seed_01',
      doc_number: '001/JG-GA/EXT/XII/2026',
      unit_id: 'unit_jgh',
      doc_type: 'EXT',
      subject: 'Perpanjangan Kontrak Sewa Kendaraan Operasional Holding Q1 2027',
      recipient: 'PT Mitra Armada Nusantara',
      pic_name: 'Syahrul',
      doc_date: '2026-12-03',
      status: 'issued',
      notes: 'Kontrak tahunan Holding',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: '2026-12-03T02:15:00Z',
      updated_at: '2026-12-03T02:15:00Z'
    },
    {
      id: 'doc_seed_02',
      doc_number: '001/JG-GA/BA/XII/2026',
      unit_id: 'dept_rpl',
      doc_type: 'BA',
      subject: 'Berita Acara Stock Opname Aset & General Services Rumah Plajau',
      recipient: 'Arsip GA Holding',
      pic_name: 'Syahrul',
      doc_date: '2026-12-10',
      status: 'issued',
      notes: 'Melampirkan selisih hitung fisik periode Desember',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: '2026-12-10T04:00:00Z',
      updated_at: '2026-12-11T01:30:00Z'
    },
    {
      id: 'doc_seed_03',
      doc_number: '001/JG-GA/ST/XII/2026',
      unit_id: 'unit_jb',
      doc_type: 'ST',
      subject: 'Surat Tugas Pengantaran Direksi & Inspeksi Site Batulicin - Banjarmasin',
      recipient: 'Dony Krisdiyanto (Driver Pool)',
      pic_name: 'Syahrul',
      doc_date: '2026-12-14',
      status: 'issued',
      notes: 'Unit DA 1482 JG',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: '2026-12-14T01:20:00Z',
      updated_at: '2026-12-14T01:20:00Z'
    },
    {
      id: 'doc_seed_04',
      doc_number: '001/JG-GA/SPK/XII/2026',
      unit_id: 'dept_pgn',
      doc_type: 'SPK',
      subject: 'SPK Pengadaan Media Tanam, Pupuk Organik & Pemeliharaan Nursery',
      recipient: 'CV Hijau Lestari Borneo',
      pic_name: 'Syahrul',
      doc_date: '2026-12-18',
      status: 'issued',
      notes: 'Termin 30 hari setelah BAST',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: '2026-12-18T03:00:00Z',
      updated_at: '2026-12-18T06:45:00Z'
    },
    {
      id: 'doc_seed_05',
      doc_number: '001/JG-GA/MEMO/XII/2026',
      unit_id: 'dept_lt7',
      doc_type: 'MEMO',
      subject: 'Jadwal Pemeliharaan AC Chiller & Pembersihan Ruang Rapat Lantai 7',
      recipient: 'Seluruh Divisi Lantai 7',
      pic_name: 'Syahrul',
      doc_date: '2026-12-22',
      status: 'draft',
      notes: 'Menunggu konfirmasi jadwal akhir tahun',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: '2026-12-22T02:10:00Z',
      updated_at: '2026-12-22T02:10:00Z'
    },
    {
      id: 'doc_seed_06',
      doc_number: '002/JG-GA/EXT/XII/2026',
      unit_id: 'unit_jmt',
      doc_type: 'EXT',
      subject: 'Permohonan Penawaran Jasa Catering & Pantry Lantai 7 & Hanggar 2027',
      recipient: 'PT Jhonlin Catering Services',
      pic_name: 'Syahrul',
      doc_date: '2026-12-24',
      status: 'issued',
      notes: 'Evaluasi vendor tahunan',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: '2026-12-24T05:00:00Z',
      updated_at: '2026-12-24T05:00:00Z'
    }
  ];

  const fleet = [
    {
      id: 'flt_seed_01',
      plate_number: 'DA 1482 JG',
      unit_id: 'unit_jgh',
      vehicle_model: 'Toyota Innova Zenix 2.0 Q HV',
      vendor_name: 'PT Mitra Armada Nusantara',
      driver_name: 'Dony Krisdiyanto',
      contract_start: '2026-01-01',
      contract_end: '2027-01-01',
      monthly_cost: 14500000,
      status: 'active',
      notes: 'Operasional Holding Batulicin - Banjarmasin',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    },
    {
      id: 'flt_seed_02',
      plate_number: 'DA 8921 BA',
      unit_id: 'unit_jb',
      vehicle_model: 'Mitsubishi Triton 4x4 GLS Double Cabin',
      vendor_name: 'PT Borneo Rental Mandiri',
      driver_name: 'Kasiran',
      contract_start: '2026-02-01',
      contract_end: '2027-01-18',
      monthly_cost: 18750000,
      status: 'active',
      notes: 'Site support mining & operasional lapangan',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    },
    {
      id: 'flt_seed_03',
      plate_number: 'DA 1109 HR',
      unit_id: 'dept_hgr',
      vehicle_model: 'Toyota Alphard 2.5 G Executive',
      vendor_name: 'PT Prima Executive Transport',
      driver_name: 'Agus Sutikno',
      contract_start: '2026-03-01',
      contract_end: '2027-02-28',
      monthly_cost: 34000000,
      status: 'active',
      notes: 'Antar-jemput tamu VIP Hanggar',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    },
    {
      id: 'flt_seed_04',
      plate_number: 'DA 7743 KL',
      unit_id: 'unit_jar',
      vehicle_model: 'Toyota Hilux 4x4 Double Cabin G',
      vendor_name: 'PT Borneo Rental Mandiri',
      driver_name: 'Hendra Wijaya',
      contract_start: '2026-01-15',
      contract_end: '2027-01-14',
      monthly_cost: 17900000,
      status: 'maintenance',
      notes: 'Servis berkala 40.000 km & penggantian kampas rem',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    },
    {
      id: 'flt_seed_05',
      plate_number: 'DA 2310 MT',
      unit_id: 'unit_jmt',
      vehicle_model: 'Toyota Fortuner 2.8 VRZ 4x4',
      vendor_name: 'PT Mitra Armada Nusantara',
      driver_name: 'Rahmat Hidayat',
      contract_start: '2026-06-01',
      contract_end: '2027-05-31',
      monthly_cost: 21500000,
      status: 'active',
      notes: 'Koordinasi pelabuhan & operasional marine',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    },
    {
      id: 'flt_seed_06',
      plate_number: 'DA 9045 JL',
      unit_id: 'dept_pgn',
      vehicle_model: 'Daihatsu Gran Max Pick Up 1.5 AC',
      vendor_name: 'CV Sarana Niaga Kalsel',
      driver_name: 'Slamet Riyadi',
      contract_start: '2026-01-01',
      contract_end: '2026-12-31',
      monthly_cost: 7800000,
      status: 'active',
      notes: 'Distribusi bibit & peralatan Private Garden',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    }
  ];

  const fleet_maintenance = [
    {
      id: 'mnt_seed_01',
      fleet_id: 'flt_seed_04',
      plate_number: 'DA 7743 KL',
      service_date: '2026-12-23',
      service_type: 'Servis Berkala 40.000 KM + Rem',
      workshop: 'Auto2000 Banjarmasin',
      cost: 4850000,
      next_service_date: '2027-03-23',
      status: 'in_progress',
      notes: 'Estimasi selesai 28 Des 2026',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    },
    {
      id: 'mnt_seed_02',
      fleet_id: 'flt_seed_01',
      plate_number: 'DA 1482 JG',
      service_date: '2026-11-29',
      service_type: 'Ganti Oli & Balancing',
      workshop: 'Auto2000 Batulicin',
      cost: 1950000,
      next_service_date: '2027-02-28',
      status: 'completed',
      notes: 'Kondisi prima',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    }
  ];

  const payment_plans = [
    {
      id: 'pp_seed_01',
      plan_code: 'PP-2026-001',
      unit_id: 'unit_jgh',
      vendor_name: 'PT Mitra Armada Nusantara',
      description: 'Tagihan Sewa Armada Holding & JMT Periode Desember 2026 (2 Unit)',
      amount: 36000000,
      due_date: '2026-12-20',
      status: 'verified',
      notes: 'Faktur pajak & BAST sudah lengkap',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: '2026-12-08T02:00:00Z',
      updated_at: '2026-12-16T04:10:00Z'
    },
    {
      id: 'pp_seed_02',
      plan_code: 'PP-2026-002',
      unit_id: 'unit_jb',
      vendor_name: 'PT Borneo Rental Mandiri',
      description: 'Sewa Kendaraan Operasional Double Cabin Site Batulicin Des 2026',
      amount: 36650000,
      due_date: '2026-12-29',
      status: 'submitted',
      notes: 'Menunggu verifikasi logbook kilometer',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: '2026-12-12T03:00:00Z',
      updated_at: '2026-12-15T03:00:00Z'
    },
    {
      id: 'pp_seed_03',
      plan_code: 'PP-2026-003',
      unit_id: 'dept_pgn',
      vendor_name: 'CV Hijau Lestari Borneo',
      description: 'Pengadaan Pupuk Organik, Media Tanam & Bibit Hias Nursery',
      amount: 24750000,
      due_date: '2027-01-05',
      status: 'draft',
      notes: 'SPK No. 001/JG-GA/SPK/XII/2026',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: '2026-12-18T07:00:00Z',
      updated_at: '2026-12-18T07:00:00Z'
    },
    {
      id: 'pp_seed_04',
      plan_code: 'PP-2026-004',
      unit_id: 'dept_pdh',
      vendor_name: 'PT Boga Nusantara Segar',
      description: 'Suplai Bahan Baku & Perlengkapan Private Dining Hall Batch II Des',
      amount: 42800000,
      due_date: '2026-12-15',
      status: 'paid',
      notes: 'Dibayar via transfer Bank Mandiri 14 Des 2026',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: '2026-12-02T01:40:00Z',
      updated_at: '2026-12-14T08:00:00Z'
    },
    {
      id: 'pp_seed_05',
      plan_code: 'PP-2026-005',
      unit_id: 'dept_hgr',
      vendor_name: 'PT Prima Executive Transport',
      description: 'Sewa Alphard Executive VIP Hanggar Periode Desember 2026',
      amount: 34000000,
      due_date: '2026-12-30',
      status: 'verified',
      notes: 'Siap masuk batch pembayaran akhir bulan',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: '2026-12-11T02:20:00Z',
      updated_at: '2026-12-20T03:45:00Z'
    },
    {
      id: 'pp_seed_06',
      plan_code: 'PP-2026-006',
      unit_id: 'unit_jl',
      vendor_name: 'CV Karya Teknik Kalimantan',
      description: 'Pemeliharaan Genset & Instalasi Listrik Mess Jhonlin Lestari',
      amount: 18900000,
      due_date: '2026-12-22',
      status: 'submitted',
      notes: 'Menunggu lampiran foto penyelesaian pekerjaan',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: '2026-12-10T06:00:00Z',
      updated_at: '2026-12-19T02:00:00Z'
    }
  ];

  const stock_opname = [
    {
      id: 'opn_seed_01',
      location: 'Rumah Plajau',
      item_code: 'GS-PLJ-001',
      item_name: 'Kertas HVS A4 80gsm (Sinar Dunia)',
      category: 'ATK',
      system_qty: 45,
      physical_qty: 42,
      unit_measure: 'rim',
      counted_by: 'Evelyn Immanuella',
      counted_at: '2026-12-24T04:30:00Z',
      status: 'pending',
      notes: 'Selisih -3 rim untuk cetak dokumen rapat direksi',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    },
    {
      id: 'opn_seed_02',
      location: 'Rumah Banjar',
      item_code: 'GS-BNJ-014',
      item_name: 'Air Mineral Kemasan 600ml (Dus 24)',
      category: 'General Services',
      system_qty: 60,
      physical_qty: 54,
      unit_measure: 'dus',
      counted_by: 'Norhayati',
      counted_at: '2026-12-25T03:00:00Z',
      status: 'pending',
      notes: 'Pemakaian kunjungan tamu minggu ke-3',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    },
    {
      id: 'opn_seed_03',
      location: 'Jhonlin Lestari',
      item_code: 'AST-JL-008',
      item_name: 'APAR Powder 6 Kg (Serviced 2026)',
      category: 'Keselamatan & Aset',
      system_qty: 12,
      physical_qty: 12,
      unit_measure: 'tabung',
      counted_by: 'Asep Mursalim',
      counted_at: '2026-12-20T05:15:00Z',
      status: 'verified',
      notes: 'Sesuai catatan sistem, segel utuh',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    },
    {
      id: 'opn_seed_04',
      location: 'Hanggar',
      item_code: 'GS-HGR-005',
      item_name: 'Amenity Kit VIP Lounge & Handuk Dingin',
      category: 'Hospitality',
      system_qty: 80,
      physical_qty: 85,
      unit_measure: 'paket',
      counted_by: 'Ayuni Pangastuti',
      counted_at: '2026-12-26T02:10:00Z',
      status: 'pending',
      notes: 'Surplus +5 paket dari restock pengiriman sebelumnya belum tercatat',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    },
    {
      id: 'opn_seed_05',
      location: 'Lantai 7',
      item_code: 'ATK-LT7-022',
      item_name: 'Toner Cartridge HP 89A Black Original',
      category: 'ATK & IT',
      system_qty: 8,
      physical_qty: 6,
      unit_measure: 'pcs',
      counted_by: 'Erni Mulia Sari',
      counted_at: '2026-12-26T06:00:00Z',
      status: 'pending',
      notes: '2 cartridge sudah terpasang di printer Finance & GA',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    },
    {
      id: 'opn_seed_06',
      location: 'Private Garden & Nursery',
      item_code: 'GRD-003',
      item_name: 'Pupuk NPK Mutiara 16-16-16 (Sak 50kg)',
      category: 'Garden & Nursery',
      system_qty: 18,
      physical_qty: 18,
      unit_measure: 'sak',
      counted_by: 'Aulia Fitriana',
      counted_at: '2026-12-21T01:45:00Z',
      status: 'verified',
      notes: 'Sudah diverifikasi',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      updated_at: now
    }
  ];

  const tasks = [
    {
      id: 'tsk_seed_01',
      title: 'Follow-up pencairan PP-2026-001 ke Finance Holding',
      priority: 'high',
      due_date: '2026-12-28',
      unit_id: 'unit_jgh',
      linked_ref: 'PP-2026-001',
      status: 'todo',
      notes: 'Pastikan BAST & faktur pajak PT Mitra Armada Nusantara terlampir',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: now,
      updated_at: now
    },
    {
      id: 'tsk_seed_02',
      title: 'Konfirmasi perpanjangan kontrak sewa DA 9045 JL & DA 1482 JG',
      priority: 'high',
      due_date: '2026-12-29',
      unit_id: 'dept_pgn',
      linked_ref: 'DA 9045 JL',
      status: 'todo',
      notes: 'Kontrak berakhir akhir tahun (H-4 & H-5)',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: now,
      updated_at: now
    },
    {
      id: 'tsk_seed_03',
      title: 'Verifikasi fisik selisih Toner HP 89A di Lantai 7',
      priority: 'normal',
      due_date: '2026-12-30',
      unit_id: 'dept_lt7',
      linked_ref: 'ATK-LT7-022',
      status: 'todo',
      notes: 'Cek tanda terima pemasangan printer Finance & GA',
      created_by: 'Syahrul',
      updated_by: 'Syahrul',
      created_at: now,
      updated_at: now
    }
  ];

  const activity_log = [
    {
      id: 'act_seed_01',
      module: 'system',
      action: 'INIT',
      record_id: 'holding',
      summary: 'Inisialisasi JG-GA Holding Command Center v2.0 — Personal Workspace Syahrul',
      actor: 'Syahrul',
      actor_role: 'Admin',
      timestamp: '2026-12-27T01:00:00Z'
    },
    {
      id: 'act_seed_02',
      module: 'payment_plans',
      action: 'VERIFY',
      record_id: 'pp_seed_05',
      summary: 'Verifikasi Payment Plan PP-2026-005 (PT Prima Executive Transport — Rp 34.000.000)',
      actor: 'Syahrul',
      actor_role: 'Admin',
      timestamp: '2026-12-27T03:45:00Z'
    }
  ];

  return {
    units,
    documents,
    fleet,
    fleet_maintenance,
    payment_plans,
    stock_opname,
    tasks,
    activity_log
  };
}
