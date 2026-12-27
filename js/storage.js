/**
 * JG-GA Holding Command Center — Unified Offline-First Store
 *
 * Uses `jg_ga_v1_` prefix in localStorage for instant synchronous access,
 * mirrored asynchronously to IndexedDB (`jg_ga_v1_idb`) for durability.
 * Manages: units (27 business units + 8 private depts), documents, fleet,
 * fleet_maintenance, payment_plans, stock_opname, activity_log, sync_queue,
 * active PIC/role, backup age, and import mapping profiles.
 */

import { STORAGE_PREFIX, PIC_ROSTER } from './config.js';
import { uid, todayISO } from './utils/format.js';

export const COLLECTIONS = [
  'units',
  'documents',
  'fleet',
  'fleet_maintenance',
  'payment_plans',
  'stock_opname',
  'activity_log'
];

const KEY = (name) => `${STORAGE_PREFIX}${name}`;
const IDB_NAME = `${STORAGE_PREFIX}idb`;
const IDB_STORE = 'kv';

// In-memory state cache
const state = {
  units: [],
  documents: [],
  fleet: [],
  fleet_maintenance: [],
  payment_plans: [],
  stock_opname: [],
  activity_log: []
};

const listeners = new Set();

/* ============================================================================
   IndexedDB Mirror (Best-effort background persistence)
   ============================================================================ */

let idbPromise = null;

function openIDB() {
  if (idbPromise) return idbPromise;
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
  return idbPromise;
}

function mirrorToIDB(k, val) {
  openIDB().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, k);
    } catch (_) {
      // Non-fatal
    }
  });
}

/* ============================================================================
   Seed Data — 27 PT Jhonlin Group Business Units + 8 Private Departments
   ============================================================================ */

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

function buildSeedData() {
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
      notes: 'Telah disetujui GA Superintendent',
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
      recipient: 'GA Superintendent — Agil Megiansah',
      pic_name: 'Evelyn Immanuella',
      doc_date: '2026-12-10',
      status: 'issued',
      notes: 'Melampirkan selisih hitung fisik periode Desember',
      created_by: 'Evelyn Immanuella',
      updated_by: 'Agil Megiansah',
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
      pic_name: 'Aulia Fitriana',
      doc_date: '2026-12-14',
      status: 'issued',
      notes: 'Unit DA 1482 JG',
      created_by: 'Aulia Fitriana',
      updated_by: 'Aulia Fitriana',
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
      pic_name: 'Norhayati',
      doc_date: '2026-12-18',
      status: 'issued',
      notes: 'Termin 30 hari setelah BAST',
      created_by: 'Norhayati',
      updated_by: 'Agil Megiansah',
      created_at: '2026-12-18T03:00:00Z',
      updated_at: '2026-12-18T06:45:00Z'
    },
    {
      id: 'doc_seed_05',
      doc_number: '001/JG-GA/MEMO/XII/2026',
      unit_id: 'dept_lt7',
      doc_type: 'MEMO',
      subject: 'Jadwal Pemeliharaan AC Chiller & Pembersihan Ruang Rapat Lantai 7',
      recipient: 'Seluruh PIC Divisi Lantai 7',
      pic_name: 'Erni Mulia Sari',
      doc_date: '2026-12-22',
      status: 'draft',
      notes: 'Menunggu konfirmasi jadwal akhir tahun',
      created_by: 'Erni Mulia Sari',
      updated_by: 'Erni Mulia Sari',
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
      pic_name: 'Ayuni Pangastuti',
      doc_date: '2026-12-24',
      status: 'issued',
      notes: 'Evaluasi vendor tahunan',
      created_by: 'Ayuni Pangastuti',
      updated_by: 'Ayuni Pangastuti',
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
      contract_end: '2027-01-01', // H-5 critical alert!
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
      contract_end: '2027-01-18', // H-22 warning alert!
      monthly_cost: 18750000,
      status: 'active',
      notes: 'Site support mining & operasional lapangan',
      created_by: 'Syahrul',
      updated_by: 'Asep Mursalim',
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
      created_by: 'Agil Megiansah',
      updated_by: 'Agil Megiansah',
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
      contract_end: '2027-01-14', // H-18 warning alert
      monthly_cost: 17900000,
      status: 'maintenance',
      notes: 'Servis berkala 40.000 km & penggantian kampas rem',
      created_by: 'Asep Mursalim',
      updated_by: 'Asep Mursalim',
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
      contract_end: '2026-12-31', // H-4 critical alert!
      monthly_cost: 7800000,
      status: 'active',
      notes: 'Distribusi bibit & peralatan Private Garden',
      created_by: 'Asep Mursalim',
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
      created_by: 'Asep Mursalim',
      updated_by: 'Asep Mursalim',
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
      due_date: '2026-12-20', // Overdue!
      status: 'verified',
      notes: 'Faktur pajak & BAST sudah lengkap',
      created_by: 'Evelyn Immanuella',
      updated_by: 'Agil Megiansah',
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
      created_by: 'Aulia Fitriana',
      updated_by: 'Aulia Fitriana',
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
      created_by: 'Norhayati',
      updated_by: 'Norhayati',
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
      created_by: 'Erni Mulia Sari',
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
      created_by: 'Ayuni Pangastuti',
      updated_by: 'Agil Megiansah',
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
      due_date: '2026-12-22', // Overdue!
      status: 'submitted',
      notes: 'Menunggu lampiran foto penyelesaian pekerjaan',
      created_by: 'Asep Mursalim',
      updated_by: 'Asep Mursalim',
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
      created_by: 'Evelyn Immanuella',
      updated_by: 'Evelyn Immanuella',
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
      created_by: 'Norhayati',
      updated_by: 'Norhayati',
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
      created_by: 'Asep Mursalim',
      updated_by: 'Agil Megiansah',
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
      created_by: 'Ayuni Pangastuti',
      updated_by: 'Ayuni Pangastuti',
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
      created_by: 'Erni Mulia Sari',
      updated_by: 'Erni Mulia Sari',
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
      notes: 'Sudah diverifikasi Superintendent',
      created_by: 'Aulia Fitriana',
      updated_by: 'Agil Megiansah',
      updated_at: now
    }
  ];

  const activity_log = [
    {
      id: 'act_seed_01',
      module: 'system',
      action: 'INIT',
      record_id: 'holding',
      summary: 'Inisialisasi JG-GA Holding Command Center (27 Unit Bisnis + 8 Departemen Privat)',
      actor: 'Syahrul',
      actor_role: 'Admin',
      timestamp: '2026-12-26T01:00:00Z'
    },
    {
      id: 'act_seed_02',
      module: 'payment_plans',
      action: 'VERIFY',
      record_id: 'pp_seed_05',
      summary: 'Verifikasi Payment Plan PP-2026-005 (PT Prima Executive Transport — Rp 34.000.000)',
      actor: 'Agil Megiansah',
      actor_role: 'Superintendent',
      timestamp: '2026-12-26T03:45:00Z'
    },
    {
      id: 'act_seed_03',
      module: 'stock_opname',
      action: 'CREATE',
      record_id: 'opn_seed_05',
      summary: 'Input hasil hitung fisik Lantai 7: Toner Cartridge HP 89A (Delta -2 pcs)',
      actor: 'Erni Mulia Sari',
      actor_role: 'GA Officer',
      timestamp: '2026-12-26T06:00:00Z'
    }
  ];

  return {
    units,
    documents,
    fleet,
    fleet_maintenance,
    payment_plans,
    stock_opname,
    activity_log
  };
}

/* ============================================================================
   Store Initialization & Subscriptions
   ============================================================================ */

export function initStore() {
  const initialized = localStorage.getItem(KEY('initialized'));
  if (!initialized) {
    const seed = buildSeedData();
    for (const col of COLLECTIONS) {
      state[col] = seed[col];
      persistCollection(col);
    }
    localStorage.setItem(KEY('initialized'), new Date().toISOString());
  } else {
    for (const col of COLLECTIONS) {
      try {
        const raw = localStorage.getItem(KEY(col));
        state[col] = raw ? JSON.parse(raw) : [];
      } catch (err) {
        console.warn(`[Store] Corrupted ${col}, resetting empty:`, err);
        state[col] = [];
      }
    }
    // Guarantee units exist
    if (!state.units || state.units.length === 0) {
      state.units = buildSeedUnits();
      persistCollection('units');
    }
  }
  return state;
}

function persistCollection(col) {
  const data = state[col] || [];
  try {
    localStorage.setItem(KEY(col), JSON.stringify(data));
  } catch (err) {
    console.error(`[Store] localStorage quota exceeded on ${col}:`, err);
  }
  mirrorToIDB(KEY(col), data);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify(changedCollection) {
  for (const fn of listeners) {
    try {
      fn(changedCollection);
    } catch (err) {
      console.error('[Store] Listener error:', err);
    }
  }
}

/* ============================================================================
   Active User / PIC Context
   ============================================================================ */

export function getActiveUser() {
  const savedId = localStorage.getItem(KEY('active_user')) || 'syahrul';
  return PIC_ROSTER.find((u) => u.id === savedId) || PIC_ROSTER[0];
}

export function setActiveUser(userId) {
  const found = PIC_ROSTER.find((u) => u.id === userId) || PIC_ROSTER[0];
  localStorage.setItem(KEY('active_user'), found.id);
  notify('active_user');
  return found;
}

export function canApproveOrVerify(user = getActiveUser()) {
  return user.role === 'Admin' || user.role === 'Superintendent';
}

/* ============================================================================
   Sync Queue Tracking
   ============================================================================ */

export function getSyncQueue() {
  try {
    const raw = localStorage.getItem(KEY('sync_queue'));
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

function enqueueSync(collection, op, recordId) {
  if (collection === 'activity_log') return;
  const queue = getSyncQueue();
  // Deduplicate by collection + recordId
  const filtered = queue.filter((q) => !(q.collection === collection && q.record_id === recordId));
  filtered.push({
    id: uid('sq'),
    collection,
    op, // 'upsert' | 'delete'
    record_id: recordId,
    queued_at: new Date().toISOString()
  });
  localStorage.setItem(KEY('sync_queue'), JSON.stringify(filtered));
}

export function clearSyncQueue() {
  localStorage.setItem(KEY('sync_queue'), JSON.stringify([]));
  localStorage.setItem(KEY('last_sync_at'), new Date().toISOString());
  notify('sync_queue');
}

export function getLastSyncAt() {
  return localStorage.getItem(KEY('last_sync_at')) || null;
}

/* ============================================================================
   Backup Age Tracking
   ============================================================================ */

export function getLastBackupAt() {
  return localStorage.getItem(KEY('last_backup_at')) || null;
}

export function markBackupNow() {
  const now = new Date().toISOString();
  localStorage.setItem(KEY('last_backup_at'), now);
  notify('backup');
  return now;
}

/* ============================================================================
   Import Mapping Profile Persistence (per module + sheet signature)
   ============================================================================ */

export function getImportProfiles() {
  try {
    const raw = localStorage.getItem(KEY('import_profiles'));
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

export function saveImportProfile(profileKey, mappingObj) {
  const profiles = getImportProfiles();
  profiles[profileKey] = {
    mapping: mappingObj,
    saved_at: new Date().toISOString()
  };
  localStorage.setItem(KEY('import_profiles'), JSON.stringify(profiles));
}

/* ============================================================================
   Activity / Audit Log Helper
   ============================================================================ */

export function logActivity(module, action, summary, recordId = '') {
  const user = getActiveUser();
  const entry = {
    id: uid('act'),
    module,
    action,
    record_id: recordId,
    summary,
    actor: user.name,
    actor_role: user.role,
    timestamp: new Date().toISOString()
  };
  state.activity_log = [entry, ...(state.activity_log || [])].slice(0, 500);
  persistCollection('activity_log');
}

/* ============================================================================
   CRUD Operations with Automatic Audit Stamps
   ============================================================================ */

export function getCollection(col) {
  return [...(state[col] || [])];
}

export function getUnitMap() {
  const map = new Map();
  for (const u of state.units || []) {
    map.set(u.id, u);
  }
  return map;
}

export function getUnitLabel(unitId) {
  if (!unitId) return '—';
  const u = (state.units || []).find((item) => item.id === unitId);
  return u ? `${u.code} — ${u.name}` : unitId;
}

export function getUnitShort(unitId) {
  if (!unitId) return '—';
  const u = (state.units || []).find((item) => item.id === unitId);
  return u ? u.code : unitId;
}

/**
 * Smartly resolves a unit name, code, or partial PT name from Excel imports to a valid unit_id.
 */
export function resolveUnitId(rawValue) {
  if (!rawValue) return '';
  const needle = String(rawValue).trim().toLowerCase();
  if (!needle) return '';
  const units = state.units || [];

  // 1. Exact ID or exact Code
  let found = units.find(
    (u) => u.id.toLowerCase() === needle || u.code.toLowerCase() === needle
  );
  if (found) return found.id;

  // 2. Exact Name
  found = units.find((u) => u.name.toLowerCase() === needle);
  if (found) return found.id;

  // 3. Normalized without "PT " prefix
  const cleanNeedle = needle.replace(/^pt\.?\s+/i, '').replace(/\s+tbk\.?$/i, '').trim();
  found = units.find((u) => {
    const cleanName = u.name.toLowerCase().replace(/^pt\.?\s+/i, '').replace(/\s+tbk\.?$/i, '').trim();
    return cleanName === cleanNeedle || cleanName.includes(cleanNeedle) || cleanNeedle.includes(cleanName);
  });
  return found ? found.id : '';
}

export function upsertRecord(col, record, { logSummary = '', silent = false } = {}) {
  const user = getActiveUser();
  const now = new Date().toISOString();
  const list = state[col] || [];
  const existingIdx = record.id ? list.findIndex((r) => r.id === record.id) : -1;

  let saved;
  if (existingIdx >= 0) {
    saved = {
      ...list[existingIdx],
      ...record,
      updated_by: user.name,
      updated_at: now
    };
    list[existingIdx] = saved;
  } else {
    saved = {
      ...record,
      id: record.id || uid(col.slice(0, 3)),
      created_by: record.created_by || user.name,
      updated_by: user.name,
      created_at: record.created_at || now,
      updated_at: now
    };
    list.unshift(saved);
  }

  state[col] = list;
  persistCollection(col);
  enqueueSync(col, 'upsert', saved.id);

  if (!silent && col !== 'activity_log') {
    const action = existingIdx >= 0 ? 'UPDATE' : 'CREATE';
    logActivity(col, action, logSummary || `${action} record ${saved.id} di ${col}`, saved.id);
  }

  notify(col);
  return saved;
}

export function deleteRecord(col, id, { logSummary = '' } = {}) {
  const list = state[col] || [];
  const target = list.find((r) => r.id === id);
  if (!target) return false;

  state[col] = list.filter((r) => r.id !== id);
  persistCollection(col);
  enqueueSync(col, 'delete', id);

  if (col !== 'activity_log') {
    logActivity(col, 'DELETE', logSummary || `Hapus data ${id} dari ${col}`, id);
  }

  notify(col);
  return true;
}

/**
 * Bulk import (used by Smart Data Loader) with Upsert or Append semantics.
 */
export function bulkImportRecords(col, records, { mode = 'upsert', matchField = 'id', sourceLabel = 'Smart Loader' } = {}) {
  const user = getActiveUser();
  const now = new Date().toISOString();
  const list = [...(state[col] || [])];
  let inserted = 0;
  let updated = 0;

  for (const rawRec of records) {
    const rec = { ...rawRec };
    let matchIdx = -1;

    if (mode === 'upsert') {
      if (matchField && rec[matchField]) {
        const keyVal = String(rec[matchField]).trim().toLowerCase();
        matchIdx = list.findIndex((item) => String(item[matchField] || '').trim().toLowerCase() === keyVal);
      }
      if (matchIdx === -1 && rec.id) {
        matchIdx = list.findIndex((item) => item.id === rec.id);
      }
    }

    if (matchIdx >= 0) {
      const merged = {
        ...list[matchIdx],
        ...rec,
        id: list[matchIdx].id,
        updated_by: user.name,
        updated_at: now
      };
      list[matchIdx] = merged;
      enqueueSync(col, 'upsert', merged.id);
      updated += 1;
    } else {
      const created = {
        ...rec,
        id: (mode === 'append' ? uid(col.slice(0, 3)) : (rec.id || uid(col.slice(0, 3)))),
        created_by: user.name,
        updated_by: user.name,
        created_at: now,
        updated_at: now
      };
      list.unshift(created);
      enqueueSync(col, 'upsert', created.id);
      inserted += 1;
    }
  }

  state[col] = list;
  persistCollection(col);
  logActivity(
    col,
    'IMPORT',
    `Impor ${sourceLabel} (${mode.toUpperCase()}): ${inserted} baru, ${updated} diperbarui di ${col}`,
    ''
  );
  notify(col);
  return { inserted, updated, total: inserted + updated };
}

/**
 * Replace an entire collection (used during Supabase Pull or JSON Restore).
 */
export function replaceCollection(col, records) {
  state[col] = Array.isArray(records) ? records : [];
  persistCollection(col);
  notify(col);
}

/* ============================================================================
   Full JSON Backup & Restore + Reset Demo Data
   ============================================================================ */

export function exportFullBackupJSON() {
  const payload = {
    app: 'JG-GA Holding Command Center',
    schema_version: 'jg_ga_v1',
    exported_at: new Date().toISOString(),
    exported_by: getActiveUser().name,
    data: {}
  };
  for (const col of COLLECTIONS) {
    payload.data[col] = getCollection(col);
  }
  markBackupNow();
  logActivity('system', 'BACKUP', 'Ekspor full backup JSON lokal seluruh modul JG-GA');
  return JSON.stringify(payload, null, 2);
}

export function restoreFullBackupJSON(jsonString) {
  const parsed = JSON.parse(jsonString);
  const data = parsed && parsed.data ? parsed.data : parsed;
  if (!data || typeof data !== 'object') {
    throw new Error('Format file backup JSON tidak valid.');
  }

  let restoredCounts = {};
  for (const col of COLLECTIONS) {
    if (Array.isArray(data[col])) {
      state[col] = data[col];
      persistCollection(col);
      restoredCounts[col] = data[col].length;
    }
  }

  logActivity('system', 'RESTORE', `Restore JSON backup berhasil (${Object.entries(restoredCounts).map(([k, v]) => `${k}:${v}`).join(', ')})`);
  notify('all');
  return restoredCounts;
}

export function resetToDemoData() {
  const seed = buildSeedData();
  for (const col of COLLECTIONS) {
    state[col] = seed[col];
    persistCollection(col);
  }
  localStorage.setItem(KEY('sync_queue'), JSON.stringify([]));
  logActivity('system', 'RESET', 'Reset database lokal ke data awal (27 Unit Bisnis + 8 Departemen Privat)');
  notify('all');
}

export function getBackupFilename() {
  return `jg-ga-backup-${todayISO()}.json`;
}
