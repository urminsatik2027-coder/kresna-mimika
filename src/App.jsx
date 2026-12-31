import React, { useState, useMemo, useRef } from 'react';
import {
  FileSpreadsheet,
  Printer,
  X,
  Search,
  BarChart3,
  FileText,
  BookOpen,
  Settings,
  Shield,
  Calendar,
  Users,
  Award,
  CheckCircle2,
  AlertCircle,
  Lock,
  KeyRound,
  LogOut,
  Eye,
  EyeOff,
  Upload,
  Plus,
  Save,
  Trash2,
  Pencil
} from 'lucide-react';

// --- KONSTANTA ---
const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

const BIDANG_OPTIONS = ['Keamanan', 'Ekonomi', 'Sosbud', 'Politik', 'Kamneg'];

const CATEGORIES = [
  'LI', 'LAPHAR', 'LHK', 'INFOSUS', 'KIRKAT',
  'KIRSUS', 'TELAHAAN', 'NOTA DINAS', 'SURAT KELUAR'
];

// --- HELPER ---
const formatTanggalIndonesia = (isoDate) => {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = parts[0];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parts[2];
  return `${day} ${MONTHS_ID[monthIdx] || ''} ${year}`;
};

const getMonthFromIso = (isoDate) => {
  if (!isoDate) return 0;
  const parts = isoDate.split('-');
  return parts.length === 3 ? parseInt(parts[1], 10) - 1 : 0;
};

const extractRegSequence = (nomorRegistrasi, fallbackIndex = 1) => {
  if (!nomorRegistrasi) return fallbackIndex;
  const match = nomorRegistrasi.match(/R\/[A-Z]+-(\d+)\//i);
  if (match && match[1]) return parseInt(match[1], 10);
  const skMatch = nomorRegistrasi.match(/^B\s*\/\s*(\d+)\s*\//i);
  if (skMatch && skMatch[1]) return parseInt(skMatch[1], 10);
  return fallbackIndex;
};

const generateAutoRegNumber = (categoryId, year, isoDate, existingRecords) => {
  const catRecords = existingRecords.filter(r => r.category === categoryId && r.year === year);
  const maxSeq = catRecords.reduce((max, r, idx) => {
    const seq = r.noUrut || extractRegSequence(r.nomorRegistrasi, idx + 1);
    return seq > max ? seq : max;
  }, 0);
  const nextSeq = maxSeq + 1;
  const seqStr = String(nextSeq).padStart(2, '0');
  const monthIdx = getMonthFromIso(isoDate);
  const roman = ROMAN_MONTHS[monthIdx] || 'I';
  if (categoryId === 'SURAT KELUAR') {
    return `B / ${seqStr} / ${roman} / ${year} / Intelkam`;
  }
  const prefixMap = {
    LI: 'LI',
    LAPHAR: 'LHI',
    LHK: 'LHK',
    INFOSUS: 'INFOSUS',
    KIRKAT: 'KIRKAT',
    KIRSUS: 'KIRSUS',
    TELAHAAN: 'TELAHAAN',
    'NOTA DINAS': 'ND',
    'SURAT KELUAR': 'SK'
  };
  const prefix = prefixMap[categoryId] || categoryId;
  return `R/${prefix}-${seqStr}/${roman}/${year}/Intelkam`;
};

// Mengurutkan ulang record dalam satu kategori & tahun berdasarkan tanggal terbit (kronologis)
const renumberRecordsByDate = (allRecords, categoryId, year) => {
  const target = allRecords
    .filter(r => r.category === categoryId && r.year === year)
    .sort((a, b) => {
      const dateCmp = (a.tanggalPembuatan || '').localeCompare(b.tanggalPembuatan || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.id || '').localeCompare(b.id || '');
    });

  const prefixMap = {
    LI: 'LI',
    LAPHAR: 'LHI',
    LHK: 'LHK',
    INFOSUS: 'INFOSUS',
    KIRKAT: 'KIRKAT',
    KIRSUS: 'KIRSUS',
    TELAHAAN: 'TELAHAAN',
    'NOTA DINAS': 'ND',
    'SURAT KELUAR': 'SK'
  };

  const updatedMap = {};
  target.forEach((rec, idx) => {
    const seq = idx + 1;
    const seqStr = String(seq).padStart(2, '0');
    const monthIdx = getMonthFromIso(rec.tanggalPembuatan);
    const roman = ROMAN_MONTHS[monthIdx] || 'I';
    const nomorRegistrasi =
      categoryId === 'SURAT KELUAR'
        ? `B / ${seqStr} / ${roman} / ${year} / Intelkam`
        : `R/${prefixMap[categoryId] || categoryId}-${seqStr}/${roman}/${year}/Intelkam`;

    updatedMap[rec.id] = {
      ...rec,
      noUrut: seq,
      nomorRegistrasi
    };
  });

  return allRecords.map(r => updatedMap[r.id] || r);
};

// Ekstraksi teks sederhana dari file TXT / PDF / DOCX langsung di browser
const extractTextFromUploadedFile = async (file) => {
  try {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'txt') {
      return await file.text();
    }
    const buffer = await file.arrayBuffer();
    const decoder = new TextDecoder('latin1');
    const raw = decoder.decode(buffer);
    // Ambil potongan teks yang terbaca dari file biner PDF/DOC
    const readableMatches = raw.match(/[A-Za-z0-9\s,.\-/:()]{4,}/g) || [];
    return readableMatches.join(' ').slice(0, 15000);
  } catch {
    return '';
  }
};

// Deteksi tanggal terbit dokumen (Format Indonesia: "12 Januari 2027" atau "12-01-2027" atau "2027-01-12")
const detectDateFromText = (text, fallbackDate) => {
  if (!text) return fallbackDate;
  const monthNames = MONTHS_ID.map(m => m.toLowerCase());

  // 1) Format "12 Januari 2027"
  const idRegex = new RegExp(`(\\d{1,2})\\s+(${monthNames.join('|')})\\s+(20\\d{2})`, 'i');
  const idMatch = text.match(idRegex);
  if (idMatch) {
    const day = String(parseInt(idMatch[1], 10)).padStart(2, '0');
    const mIdx = monthNames.indexOf(idMatch[2].toLowerCase()) + 1;
    const month = String(mIdx).padStart(2, '0');
    const year = idMatch[3];
    return `${year}-${month}-${day}`;
  }

  // 2) Format "YYYY-MM-DD"
  const isoMatch = text.match(/(20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // 3) Format "DD-MM-YYYY" atau "DD/MM/YYYY"
  const dmyMatch = text.match(/\b(0?[1-9]|[12]\d|3[01])[-/](0?[1-9]|1[0-2])[-/](20\d{2})\b/);
  if (dmyMatch) {
    const day = String(parseInt(dmyMatch[1], 10)).padStart(2, '0');
    const month = String(parseInt(dmyMatch[2], 10)).padStart(2, '0');
    return `${dmyMatch[3]}-${month}-${day}`;
  }

  return fallbackDate;
};

// Deteksi field Perihal / Tentang / Pendahuluan dari teks dokumen
const detectFieldFromText = (text, keywords, fallbackText) => {
  if (!text) return fallbackText;
  for (const kw of keywords) {
    const regex = new RegExp(`${kw}\\s*[:\\-]\\s*([^\\n\\r]{5,180})`, 'i');
    const match = text.match(regex);
    if (match && match[1]) {
      return match[1].trim();
    }
  }
  return fallbackText;
};

// --- DATA AWAL 2027 (REALISTIS) ---
const LI_DUMMY_REPORTERS = [
  'Brigadir S. Wenda',
  'Bripka A. Rumawer',
  'Aipda R. Pakage',
  'Briptu M. Kambu',
  'Aiptu H. Yoku',
  'Bripda Y. Kogoya'
];

const LI_DUMMY_TOPICS = [
  'Monitoring situasi Kamtibmas di wilayah hukum Polsek Mimika Baru.',
  'Fluktuasi harga bahan pokok menjelang hari besar di Pasar Sentral Timika.',
  'Aktivitas konsolidasi organisasi masyarakat terkait isu pembangunan daerah.',
  'Pengawasan distribusi BBM bersubsidi di SPBU wilayah Kota Timika.',
  'Deteksi dini potensi gangguan keamanan pada objek vital nasional Kuala Kencana.',
  'Perkembangan situasi keamanan jalur transportasi menuju distrik pesisir.',
  'Monitoring kegiatan keagamaan dan penyampaian aspirasi masyarakat setempat.',
  'Informasi ketersediaan logistik pangan bagi masyarakat wilayah pedalaman.',
  'Pantauan arus penumpang dan barang di Bandara Mozes Kilangin Timika.',
  'Penggalangan tokoh masyarakat terkait pemeliharaan stabilitas Kamtibmas.'
];

const GENERATED_LI_RECORDS = Array.from({ length: 40 }, (_, idx) => {
  const seq = idx + 1;
  const seqStr = String(seq).padStart(2, '0');
  const monthIdx = Math.floor(idx / 3.5) % 12;
  const monthNum = String(monthIdx + 1).padStart(2, '0');
  const dayNum = String(((idx * 3) % 26) + 2).padStart(2, '0');
  const roman = ROMAN_MONTHS[monthIdx];
  const pelapor = LI_DUMMY_REPORTERS[idx % LI_DUMMY_REPORTERS.length];
  const bidang = BIDANG_OPTIONS[idx % BIDANG_OPTIONS.length];
  const perihal = `${LI_DUMMY_TOPICS[idx % LI_DUMMY_TOPICS.length]} (Seri Laporan #${seqStr})`;
  return {
    id: `li-${seq}`,
    category: 'LI',
    year: 2027,
    noUrut: seq,
    nomorRegistrasi: `R/LI-${seqStr}/${roman}/2027/Intelkam`,
    tanggalPembuatan: `2027-${monthNum}-${dayNum}`,
    pelapor,
    bidang,
    perihal,
    fileName: `LI_${seqStr}_${MONTHS_ID[monthIdx].slice(0, 3)}_2027.pdf`,
    fileUrl: `#file-li-${seqStr}`
  };
});

const INITIAL_OTHER_RECORDS = [
  {
    id: 'laphar-1',
    category: 'LAPHAR',
    year: 2027,
    noUrut: 1,
    nomorRegistrasi: 'R/LHI-01/I/2027/Intelkam',
    tanggalPembuatan: '2027-01-02',
    pendahuluan: 'Laporan Harian situasi Kamtibmas wilayah hukum Polres Mimika dalam keadaan aman dan kondusif.',
    fileName: 'LAPHAR_01_Jan_2027.pdf',
    fileUrl: '#file-laphar-01'
  },
  {
    id: 'lhk-1',
    category: 'LHK',
    year: 2027,
    noUrut: 1,
    nomorRegistrasi: 'R/LHK-01/I/2027/Intelkam',
    tanggalPembuatan: '2027-01-05',
    bidang: 'Keamanan',
    perihal: 'Monitoring pengamanan kegiatan masyarakat di Timika.',
    fileName: 'LHK_01_Jan_2027.pdf',
    fileUrl: '#file-lhk-01'
  },
  {
    id: 'infosus-1',
    category: 'INFOSUS',
    year: 2027,
    noUrut: 1,
    nomorRegistrasi: 'R/INFOSUS-01/II/2027/Intelkam',
    tanggalPembuatan: '2027-02-10',
    bidang: 'Ekonomi',
    perihal: 'Analisis ketersediaan dan distribusi BBM bersubsidi di Mimika.',
    fileName: 'INFOSUS_01_Feb_2027.pdf',
    fileUrl: '#file-infosus-01'
  },
  {
    id: 'kirkat-1',
    category: 'KIRKAT',
    year: 2027,
    noUrut: 1,
    nomorRegistrasi: 'R/KIRKAT-01/I/2027/Intelkam',
    tanggalPembuatan: '2027-01-12',
    tentang: 'Perkiraan cepat potensi kerawanan jalur transportasi pesisir.',
    fileName: 'KIRKAT_01_Jan_2027.pdf',
    fileUrl: '#file-kirkat-01'
  },
  {
    id: 'kirsus-1',
    category: 'KIRSUS',
    year: 2027,
    noUrut: 1,
    nomorRegistrasi: 'R/KIRSUS-01/III/2027/Intelkam',
    tanggalPembuatan: '2027-03-04',
    tentang: 'Perkiraan khusus pengamanan objek vital nasional.',
    fileName: 'KIRSUS_01_Mar_2027.pdf',
    fileUrl: '#file-kirsus-01'
  },
  {
    id: 'telahaan-1',
    category: 'TELAHAAN',
    year: 2027,
    noUrut: 1,
    nomorRegistrasi: 'R/TELAHAAN-01/I/2027/Intelkam',
    tanggalPembuatan: '2027-01-18',
    perihal: 'Telahaan intelijen terkait dinamika sosial masyarakat.',
    fileName: 'TELAHAAN_01_Jan_2027.pdf',
    fileUrl: '#file-telahaan-01'
  },
  {
    id: 'nd-1',
    category: 'NOTA DINAS',
    year: 2027,
    noUrut: 1,
    nomorRegistrasi: 'R/ND-01/I/2027/Intelkam',
    tanggalPembuatan: '2027-01-20',
    perihal: 'Nota Dinas penyampaian produk intelijen mingguan kepada pimpinan.',
    fileName: 'ND_01_Jan_2027.pdf',
    fileUrl: '#file-nd-01'
  },
  {
    id: 'sk-1',
    category: 'SURAT KELUAR',
    year: 2027,
    noUrut: 1,
    nomorRegistrasi: 'B / 01 / II / 2027 / Intelkam',
    tanggalPembuatan: '2027-02-02',
    perihal: 'Surat koordinasi pengamanan kegiatan daerah.',
    fileName: 'SK_01_Feb_2027.pdf',
    fileUrl: '#file-sk-01'
  }
];

const INITIAL_RECORDS = [...GENERATED_LI_RECORDS, ...INITIAL_OTHER_RECORDS];
const DEFAULT_ACCESS_PASSWORD = '31122026';
const STORAGE_PWD_KEY = 'kresna_mimika_access_password';
const STORAGE_LOGO_KEY = 'kresna_mimika_logo_sat_intelkam';
const STORAGE_RECORDS_KEY = 'kresna_mimika_records_v1';
const STORAGE_YEARS_KEY = 'kresna_mimika_years_v1';

export default function App() {
  // --- STATE AUTENTIKASI & PASSWORD ---
  const [storedPassword, setStoredPassword] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_PWD_KEY) || DEFAULT_ACCESS_PASSWORD;
    } catch {
      return DEFAULT_ACCESS_PASSWORD;
    }
  });
  // Logo Sat Intelkam (bisa diunggah ulang di menu Pengaturan)
  const [logoSatIntelkam, setLogoSatIntelkam] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_LOGO_KEY) || 'sat ik_2.png';
    } catch {
      return 'sat ik_2.png';
    }
  });
  const logoInputRef = useRef(null);

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [showLoginPwd, setShowLoginPwd] = useState(false);

  // State Ganti Password
  const [oldPasswordInput, setOldPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [pwdChangeError, setPwdChangeError] = useState('');

  const [records, setRecords] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_RECORDS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Abaikan jika gagal membaca localStorage
    }
    return INITIAL_RECORDS;
  });
  const [activeNav, setActiveNav] = useState('rekap'); // 'rekap' | 'register' | 'dashboard' | 'settings'
  const [years, setYears] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_YEARS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Abaikan jika gagal membaca localStorage
    }
    return [2027];
  });
  const [selectedYear, setSelectedYear] = useState(2027);
  const [selectedCategory, setSelectedCategory] = useState('LI');
  const [searchQuery, setSearchQuery] = useState('');
  const [rekapSubTab, setRekapSubTab] = useState('li'); // 'umum' | 'li'
  const [liRangeFrom, setLiRangeFrom] = useState(1);
  const [liRangeTo, setLiRangeTo] = useState(100);
  const [liFilterMonth, setLiFilterMonth] = useState('ALL');
  const [drillDownModal, setDrillDownModal] = useState(null);
  const [toast, setToast] = useState(null);

  // --- STATE UPLOAD PDF/WORD AUTO-FILL & INPUT MANUAL ---
  const [entryModal, setEntryModal] = useState(null); // null | { mode: 'autofill' | 'manual', category, fileName, fileUrl, formData }
  const docUploadInputRef = useRef(null);

  // --- STATE EDIT INLINE & TOMBOL SAVE PER BARIS ---
  const [editingRowId, setEditingRowId] = useState(null);
  const [editingRowData, setEditingRowData] = useState({});

  const yearRecords = useMemo(() => {
    return records.filter(r => r.year === selectedYear);
  }, [records, selectedYear]);

  const filteredBookRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return yearRecords
      .filter(r => r.category === selectedCategory)
      .filter(r => {
        if (!q) return true;
        return (
          (r.nomorRegistrasi || '').toLowerCase().includes(q) ||
          (r.perihal || '').toLowerCase().includes(q) ||
          (r.tentang || '').toLowerCase().includes(q) ||
          (r.pendahuluan || '').toLowerCase().includes(q) ||
          (r.pelapor || '').toLowerCase().includes(q) ||
          (r.bidang || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dateCmp = (a.tanggalPembuatan || '').localeCompare(b.tanggalPembuatan || '');
        if (dateCmp !== 0) return dateCmp;
        return (a.noUrut || 0) - (b.noUrut || 0);
      });
  }, [yearRecords, selectedCategory, searchQuery]);

  // --- LOGIKA KHUSUS REKAP LI (PELAPOR & RENTANG NOMOR) ---
  const liRecordsWithSeq = useMemo(() => {
    return yearRecords
      .filter(r => r.category === 'LI')
      .map((r, idx) => ({
        ...r,
        seqNum: r.noUrut || extractRegSequence(r.nomorRegistrasi, idx + 1)
      }))
      .sort((a, b) => a.seqNum - b.seqNum);
  }, [yearRecords]);

  const filteredLiForRekap = useMemo(() => {
    const minNo = Number(liRangeFrom) || 1;
    const maxNo = Number(liRangeTo) || 999999;
    return liRecordsWithSeq.filter(r => {
      const inRange = r.seqNum >= minNo && r.seqNum <= maxNo;
      const inMonth = liFilterMonth === 'ALL' || getMonthFromIso(r.tanggalPembuatan) === parseInt(liFilterMonth, 10);
      return inRange && inMonth;
    });
  }, [liRecordsWithSeq, liRangeFrom, liRangeTo, liFilterMonth]);

  const liPelaporSummary = useMemo(() => {
    const map = {};
    filteredLiForRekap.forEach(r => {
      const name = r.pelapor || 'Tanpa Nama';
      if (!map[name]) {
        map[name] = { pelapor: name, items: [] };
      }
      map[name].items.push(r);
    });
    const totalFiltered = filteredLiForRekap.length || 1;
    return Object.values(map)
      .map(entry => ({
        pelapor: entry.pelapor,
        count: entry.items.length,
        percentage: ((entry.items.length / totalFiltered) * 100).toFixed(1),
        items: entry.items.sort((a, b) => a.seqNum - b.seqNum)
      }))
      .sort((a, b) => b.count - a.count);
  }, [filteredLiForRekap]);

  const liTopPelapor = useMemo(() => {
    return liPelaporSummary.length > 0 ? liPelaporSummary[0] : null;
  }, [liPelaporSummary]);

  const liMatrixByPelaporMonth = useMemo(() => {
    const pelaporNames = Array.from(new Set(liRecordsWithSeq.map(r => r.pelapor || 'Tanpa Nama')));
    return pelaporNames.map(name => {
      const rowCounts = MONTHS_ID.map((_, mIdx) =>
        liRecordsWithSeq.filter(r => (r.pelapor || 'Tanpa Nama') === name && getMonthFromIso(r.tanggalPembuatan) === mIdx).length
      );
      const total = rowCounts.reduce((a, b) => a + b, 0);
      return { pelapor: name, rowCounts, total };
    }).sort((a, b) => b.total - a.total);
  }, [liRecordsWithSeq]);

  // Export CSV/Excel aman tanpa dependency eksternal wajib
  const exportRekapLiToExcel = () => {
    if (window.XLSX) {
      const XLSX = window.XLSX;
      const wb = XLSX.utils.book_new();
      const filterLabel = `NO ${liRangeFrom}-${liRangeTo} | ${liFilterMonth === 'ALL' ? 'SEMUA BULAN' : MONTHS_ID[parseInt(liFilterMonth, 10)].toUpperCase()} | TAHUN ${selectedYear}`;
      const rows = [
        [`REKAPITULASI LAPORAN INFORMASI (LI) — ${filterLabel}`],
        [],
        ['NO', 'NAMA / KODE PELAPOR', 'JUMLAH LI', 'PERSENTASE (%)', 'NOMOR REGISTER'],
        ...liPelaporSummary.map((row, idx) => [
          idx + 1,
          row.pelapor,
          row.count,
          `${row.percentage}%`,
          row.items.map(it => it.nomorRegistrasi).join(', ')
        ])
      ];
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'REKAP LI');
      XLSX.writeFile(wb, `REKAP_LI_${selectedYear}_NO_${liRangeFrom}-${liRangeTo}.xlsx`);
      showToast('Rekap LI berhasil diekspor ke Excel!');
    } else {
      const headers = ['NO', 'NAMA/KODE PELAPOR', 'JUMLAH LI', 'PERSENTASE', 'NOMOR REGISTER'];
      const csvRows = [
        headers.join(','),
        ...liPelaporSummary.map((row, idx) =>
          [
            idx + 1,
            `"${row.pelapor}"`,
            row.count,
            `"${row.percentage}%"`,
            `"${row.items.map(it => it.nomorRegistrasi).join('; ')}"`
          ].join(',')
        )
      ];
      const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `REKAP_LI_${selectedYear}_NO_${liRangeFrom}-${liRangeTo}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Rekap LI berhasil diunduh dalam format CSV!');
    }
  };

  // Export Buku Register (format & kolom sama persis dengan BUKU REGISTER INTELKAM POLRES MIMIKA.xlsx)
  const getRegisterSheetConfig = (category) => {
    switch (category) {
      case 'LI':
        return {
          title: `BUKU REGISTER LAPORAN INFORMASI (LI) SAT INTELKAM POLRES MIMIKA TAHUN ${selectedYear}`,
          headers: ['NO', 'NOMOR REGISTRASI', 'TANGGAL', 'PELAPOR', 'BIDANG', 'PERIHAL', 'NAMA FILE'],
          mapRow: (it, idx) => [
            idx + 1,
            it.nomorRegistrasi || '',
            formatTanggalIndonesia(it.tanggalPembuatan),
            it.pelapor || '',
            it.bidang || '',
            it.perihal || '',
            it.fileName || ''
          ]
        };
      case 'LAPHAR':
        return {
          title: `BUKU REGISTER LAPORAN HARIAN (LAPHAR) SAT INTELKAM POLRES MIMIKA TAHUN ${selectedYear}`,
          headers: ['NO', 'NOMOR REGISTRASI', 'TANGGAL', 'PENDAHULUAN', 'NAMA FILE'],
          mapRow: (it, idx) => [
            idx + 1,
            it.nomorRegistrasi || '',
            formatTanggalIndonesia(it.tanggalPembuatan),
            it.pendahuluan || '',
            it.fileName || ''
          ]
        };
      case 'KIRKAT':
      case 'KIRSUS':
        return {
          title: `BUKU REGISTER ${category} SAT INTELKAM POLRES MIMIKA TAHUN ${selectedYear}`,
          headers: ['NO', 'NOMOR REGISTRASI', 'TANGGAL', 'TENTANG', 'NAMA FILE'],
          mapRow: (it, idx) => [
            idx + 1,
            it.nomorRegistrasi || '',
            formatTanggalIndonesia(it.tanggalPembuatan),
            it.tentang || '',
            it.fileName || ''
          ]
        };
      case 'LHK':
      case 'INFOSUS':
        return {
          title: `BUKU REGISTER ${category} SAT INTELKAM POLRES MIMIKA TAHUN ${selectedYear}`,
          headers: ['NO', 'NOMOR REGISTRASI', 'TANGGAL', 'BIDANG', 'PERIHAL', 'NAMA FILE'],
          mapRow: (it, idx) => [
            idx + 1,
            it.nomorRegistrasi || '',
            formatTanggalIndonesia(it.tanggalPembuatan),
            it.bidang || '',
            it.perihal || '',
            it.fileName || ''
          ]
        };
      default:
        return {
          title: `BUKU REGISTER ${category} SAT INTELKAM POLRES MIMIKA TAHUN ${selectedYear}`,
          headers: ['NO', 'NOMOR REGISTRASI', 'TANGGAL', 'PERIHAL', 'NAMA FILE'],
          mapRow: (it, idx) => [
            idx + 1,
            it.nomorRegistrasi || '',
            formatTanggalIndonesia(it.tanggalPembuatan),
            it.perihal || '',
            it.fileName || ''
          ]
        };
    }
  };

  const exportBookRegisterToExcel = () => {
    const cfg = getRegisterSheetConfig(selectedCategory);
    const dataRows = filteredBookRecords.map(cfg.mapRow);

    if (window.XLSX) {
      const XLSX = window.XLSX;
      const wb = XLSX.utils.book_new();
      const wsRows = [
        [cfg.title],
        [],
        cfg.headers,
        ...dataRows
      ];
      const ws = XLSX.utils.aoa_to_sheet(wsRows);
      // Merge baris judul selebar kolom
      ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: cfg.headers.length - 1 } }];
      const safeSheetName = selectedCategory.slice(0, 31);
      XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
      XLSX.writeFile(wb, `BUKU_REGISTER_${selectedCategory.replace(/\s+/g, '_')}_POLRES_MIMIKA_${selectedYear}.xlsx`);
      showToast(`Buku Register ${selectedCategory} berhasil diunduh (Excel)!`);
    } else {
      // Fallback Excel (.xls) berbasis HTML Table agar kolom, border, judul & warna tetap rapi di Microsoft Excel
      const escapeHtml = (val) =>
        String(val ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');

      const colCount = cfg.headers.length;
      const theadHtml = cfg.headers
        .map(
          (h) =>
            `<th style="background-color:#0B1E3D;color:#FFFFFF;font-weight:bold;border:1px solid #000000;padding:8px 10px;text-align:center;vertical-align:middle;">${escapeHtml(h)}</th>`
        )
        .join('');

      const tbodyHtml = dataRows
        .map((row, rIdx) => {
          const bg = rIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
          const cells = row
            .map((cell, cIdx) => {
              const align = cIdx === 0 || cIdx === 2 ? 'center' : 'left';
              return `<td style="background-color:${bg};border:1px solid #000000;padding:6px 8px;text-align:${align};vertical-align:top;mso-number-format:'\\@';">${escapeHtml(cell)}</td>`;
            })
            .join('');
          return `<tr>${cells}</tr>`;
        })
        .join('');

      const excelHtml = `
        <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
          <head>
            <meta charset="UTF-8" />
            <!--[if gte mso 9]>
            <xml>
              <x:ExcelWorkbook>
                <x:ExcelWorksheets>
                  <x:ExcelWorksheet>
                    <x:Name>${escapeHtml(selectedCategory.slice(0, 31))}</x:Name>
                    <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
                  </x:ExcelWorksheet>
                </x:ExcelWorksheets>
              </x:ExcelWorkbook>
            </xml>
            <![endif]-->
          </head>
          <body>
            <table style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;">
              <tr>
                <td colspan="${colCount}" style="font-size:14pt;font-weight:bold;text-align:center;padding:12px 8px;background-color:#FFFFFF;color:#0B1E3D;">
                  ${escapeHtml(cfg.title)}
                </td>
              </tr>
              <tr><td colspan="${colCount}" style="height:10px;"></td></tr>
              <thead><tr>${theadHtml}</tr></thead>
              <tbody>${tbodyHtml}</tbody>
            </table>
          </body>
        </html>
      `;

      const blob = new Blob(['\ufeff', excelHtml], {
        type: 'application/vnd.ms-excel;charset=utf-8;'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BUKU_REGISTER_${selectedCategory.replace(/\s+/g, '_')}_POLRES_MIMIKA_${selectedYear}.xls`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Buku Register ${selectedCategory} berhasil diunduh (Excel Rapi)!`);
    }
  };

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Simpan permanen ke localStorage setiap kali data records atau years berubah
  const persistRecords = (nextRecords) => {
    try {
      const serializable = nextRecords.map(r => ({
        ...r,
        // Hindari menyimpan blob URL sementara yang kedaluwarsa setelah refresh
        fileUrl: r.fileUrl && r.fileUrl.startsWith('blob:') ? '' : r.fileUrl
      }));
      localStorage.setItem(STORAGE_RECORDS_KEY, JSON.stringify(serializable));
    } catch {
      // Abaikan jika penyimpanan penuh
    }
  };

  const handleSaveAllToStorage = () => {
    persistRecords(records);
    try {
      localStorage.setItem(STORAGE_YEARS_KEY, JSON.stringify(years));
    } catch {
      // Abaikan jika penyimpanan penuh
    }
    showToast(`Semua data (${records.length} dokumen) berhasil disimpan permanen!`);
  };

  // --- HANDLER LOGIN ---
  const handleLogin = (e) => {
    e.preventDefault();
    if (loginPassword === storedPassword) {
      setIsAuthenticated(true);
      setLoginPassword('');
      setLoginError('');
      showToast('Akses diterima. Selamat datang di KRESNA MIMIKA!');
    } else {
      setLoginError('Password salah! Silakan coba lagi.');
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    setLoginPassword('');
    setLoginError('');
    showToast('Anda telah keluar. Aplikasi terkunci.');
  };

  // --- HANDLER GANTI PASSWORD (WAJIB PASSWORD LAMA) ---
  const handleChangePassword = (e) => {
    e.preventDefault();
    setPwdChangeError('');

    if (oldPasswordInput !== storedPassword) {
      setPwdChangeError('Password sebelumnya tidak sesuai! Anda wajib mengetahui password lama.');
      return;
    }
    if (!newPasswordInput || newPasswordInput.length < 4) {
      setPwdChangeError('Password baru minimal harus 4 karakter.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPwdChangeError('Konfirmasi password baru tidak cocok.');
      return;
    }

    setStoredPassword(newPasswordInput);
    try {
      localStorage.setItem(STORAGE_PWD_KEY, newPasswordInput);
    } catch {
      // Abaikan jika localStorage tidak tersedia
    }
    setOldPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    showToast('Password akses berhasil diperbarui!');
  };

  // --- HELPER TANGGAL & INPUT MANUAL ---
  const getTodayIsoInSelectedYear = () => {
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${selectedYear}-${mm}-${dd}`;
  };

  const openManualModal = () => {
    const todayIso = getTodayIsoInSelectedYear();
    const autoNo = generateAutoRegNumber(selectedCategory, selectedYear, todayIso, records);
    setEntryModal({
      mode: 'manual',
      category: selectedCategory,
      fileName: '',
      fileUrl: '',
      formData: {
        nomorRegistrasi: autoNo,
        tanggalPembuatan: todayIso,
        pelapor: selectedCategory === 'LI' ? LI_DUMMY_REPORTERS[0] : '',
        bidang: ['LI', 'LHK', 'INFOSUS'].includes(selectedCategory) ? BIDANG_OPTIONS[0] : '',
        perihal: '',
        tentang: '',
        pendahuluan: ''
      }
    });
  };

  const handleDocUploadAutoFill = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const rawName = file.name.replace(/\.(pdf|docx?|txt)$/i, '').replace(/[_-]+/g, ' ').trim();
    const fallbackDate = getTodayIsoInSelectedYear();
    const fileUrl = URL.createObjectURL(file);

    // Baca isi teks file secara otomatis untuk mencari tanggal terbit & informasi penting
    const extractedText = await extractTextFromUploadedFile(file);
    const combinedText = `${rawName} ${extractedText}`;

    // Deteksi tanggal terbit dari isi dokumen / nama file
    const detectedDate = detectDateFromText(combinedText, fallbackDate);
    const autoNo = generateAutoRegNumber(selectedCategory, selectedYear, detectedDate, records);

    // Deteksi cerdas bidang & pelapor dari isi dokumen atau nama file
    const lowerCombined = combinedText.toLowerCase();
    const detectedBidang =
      BIDANG_OPTIONS.find(b => lowerCombined.includes(b.toLowerCase())) || BIDANG_OPTIONS[0];
    const detectedPelapor =
      LI_DUMMY_REPORTERS.find(p => lowerCombined.includes(p.split(' ').pop().toLowerCase())) ||
      detectFieldFromText(extractedText, ['Pelapor', 'Penyusun', 'Dari'], LI_DUMMY_REPORTERS[0]);

    const detectedPerihal = detectFieldFromText(
      extractedText,
      ['Perihal', 'Hal', 'Tentang'],
      `Hasil pembacaan otomatis dokumen: ${rawName}`
    );
    const detectedPendahuluan = detectFieldFromText(
      extractedText,
      ['Pendahuluan', 'Uraian', 'Fakta'],
      `Berdasarkan dokumen ${file.name}, dilaporkan situasi Kamtibmas terkait: ${rawName}.`
    );

    setEntryModal({
      mode: 'autofill',
      category: selectedCategory,
      fileName: file.name,
      fileUrl,
      formData: {
        nomorRegistrasi: autoNo,
        tanggalPembuatan: detectedDate,
        pelapor: selectedCategory === 'LI' ? detectedPelapor : '',
        bidang: ['LI', 'LHK', 'INFOSUS'].includes(selectedCategory) ? detectedBidang : '',
        perihal: ['LI', 'LHK', 'INFOSUS', 'TELAHAAN', 'NOTA DINAS', 'SURAT KELUAR'].includes(selectedCategory)
          ? detectedPerihal
          : '',
        tentang: ['KIRKAT', 'KIRSUS'].includes(selectedCategory)
          ? detectedPerihal
          : '',
        pendahuluan: selectedCategory === 'LAPHAR'
          ? detectedPendahuluan
          : ''
      }
    });
    e.target.value = '';
    showToast(`Dokumen "${file.name}" dibaca! Tanggal terbit terdeteksi: ${formatTanggalIndonesia(detectedDate)}`);
  };

  const handleSaveEntry = (e) => {
    e.preventDefault();
    if (!entryModal) return;
    const { category, fileName, fileUrl, formData } = entryModal;
    const newRecord = {
      id: `${category.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`,
      category,
      year: selectedYear,
      noUrut: 1,
      nomorRegistrasi: '',
      tanggalPembuatan: formData.tanggalPembuatan,
      pelapor: category === 'LI' ? formData.pelapor : undefined,
      bidang: ['LI', 'LHK', 'INFOSUS'].includes(category) ? formData.bidang : undefined,
      perihal: ['LI', 'LHK', 'INFOSUS', 'TELAHAAN', 'NOTA DINAS', 'SURAT KELUAR'].includes(category)
        ? formData.perihal
        : undefined,
      tentang: ['KIRKAT', 'KIRSUS'].includes(category) ? formData.tentang : undefined,
      pendahuluan: category === 'LAPHAR' ? formData.pendahuluan : undefined,
      fileName: fileName || `${category.replace(/\s+/g, '_')}_${selectedYear}.pdf`,
      fileUrl: fileUrl || `#file-${category}-${Date.now()}`
    };

    // Sisipkan dokumen lalu urutkan ulang & beri nomor registrasi sesuai urutan tanggal terbit
    setRecords(prev => {
      const next = renumberRecordsByDate([...prev, newRecord], category, selectedYear);
      persistRecords(next);
      return next;
    });
    setEntryModal(null);
    showToast(`Dokumen disimpan permanen & diurutkan sesuai tanggal terbit di Buku Register ${category}!`);
  };

  const handleStartEditRow = (item) => {
    setEditingRowId(item.id);
    setEditingRowData({
      tanggalPembuatan: item.tanggalPembuatan || getTodayIsoInSelectedYear(),
      pelapor: item.pelapor || '',
      bidang: item.bidang || BIDANG_OPTIONS[0],
      perihal: item.perihal || item.tentang || item.pendahuluan || ''
    });
  };

  const handleSaveRowEdit = (item) => {
    setRecords(prev => {
      const updated = prev.map(r => {
        if (r.id !== item.id) return r;
        return {
          ...r,
          tanggalPembuatan: editingRowData.tanggalPembuatan,
          pelapor: r.category === 'LI' ? editingRowData.pelapor : r.pelapor,
          bidang: ['LI', 'LHK', 'INFOSUS'].includes(r.category) ? editingRowData.bidang : r.bidang,
          perihal: ['LI', 'LHK', 'INFOSUS', 'TELAHAAN', 'NOTA DINAS', 'SURAT KELUAR'].includes(r.category)
            ? editingRowData.perihal
            : r.perihal,
          tentang: ['KIRKAT', 'KIRSUS'].includes(r.category) ? editingRowData.perihal : r.tentang,
          pendahuluan: r.category === 'LAPHAR' ? editingRowData.perihal : r.pendahuluan
        };
      });
      const next = renumberRecordsByDate(updated, item.category, item.year);
      persistRecords(next);
      return next;
    });
    setEditingRowId(null);
    setEditingRowData({});
    showToast('Perubahan item berhasil disimpan permanen & diurutkan sesuai tanggal!');
  };

  const handleDeleteRecord = (id) => {
    setRecords(prev => {
      const target = prev.find(r => r.id === id);
      const remaining = prev.filter(r => r.id !== id);
      const next = target
        ? renumberRecordsByDate(remaining, target.category, target.year)
        : remaining;
      persistRecords(next);
      return next;
    });
    showToast('Dokumen dihapus & perubahan tersimpan permanen.');
  };

  // --- LAYAR LOGIN (AKSES PERTAMA) ---
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#0B1E3D] via-[#1E3A8A] to-[#0B1E3D] flex items-center justify-center p-4 font-sans">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border-4 border-[#F59E0B]">
          <div className="bg-gradient-to-b from-[#0B1E3D] to-[#1E3A8A] px-6 py-8 text-center text-white border-b-4 border-[#F59E0B]">
            <div className="w-24 h-24 mx-auto mb-3 rounded-2xl bg-white/10 p-2 border-2 border-[#F59E0B] flex items-center justify-center shadow-lg overflow-hidden">
              <img
                src={logoSatIntelkam}
                alt="Logo Sat Intelkam"
                className="w-full h-full object-contain"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = 'https://placehold.co/160x160/0B1E3D/FCD34D?text=SAT+INTELKAM';
                }}
              />
            </div>
            <h1 className="text-2xl font-extrabold tracking-wide text-[#FCD34D]">KRESNA MIMIKA</h1>
            <p className="text-xs text-amber-100 font-semibold mt-1">E-Register Sat Intelkam Polres Mimika</p>
          </div>

          <form onSubmit={handleLogin} className="p-6 space-y-4">
            <div className="text-center mb-2">
              <h2 className="text-sm font-extrabold text-[#0B1E3D] uppercase flex items-center justify-center gap-2">
                <Lock className="w-4 h-4 text-[#1E3A8A]" />
                Akses Terkunci
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Masukkan password akses untuk membuka aplikasi.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1.5">
                Password Akses
              </label>
              <div className="relative">
                <input
                  type={showLoginPwd ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => {
                    setLoginPassword(e.target.value);
                    setLoginError('');
                  }}
                  placeholder="Masukkan password..."
                  className="w-full px-4 py-2.5 pr-10 rounded-xl border border-slate-300 text-sm font-semibold text-[#0B1E3D] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPwd(!showLoginPwd)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showLoginPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {loginError && (
                <p className="text-xs font-bold text-rose-600 mt-2 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {loginError}
                </p>
              )}
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-[#0B1E3D] hover:bg-[#1E3A8A] text-[#FCD34D] font-extrabold text-sm shadow transition"
            >
              Masuk ke Aplikasi
            </button>

            <div className="pt-3 border-t border-slate-100 text-center">
              <p className="text-[11px] text-slate-400">
                Password akses pertama default: <strong className="text-slate-600">31122026</strong>
              </p>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col md:flex-row font-sans text-slate-800">
      {/* --- SIDEBAR --- */}
      <aside className="w-full md:w-64 bg-gradient-to-b from-[#0B1E3D] to-[#1E3A8A] text-white flex flex-col shrink-0 border-r-4 border-[#F59E0B]">
        <div className="p-5 border-b border-blue-800/80">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-12 h-12 rounded-xl bg-white/10 p-1 border-2 border-[#F59E0B] flex items-center justify-center shadow overflow-hidden shrink-0">
              <img
                src={logoSatIntelkam}
                alt="Logo Sat Intelkam"
                className="w-full h-full object-contain"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = 'https://placehold.co/96x96/0B1E3D/FCD34D?text=IK';
                }}
              />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-wide text-[#FCD34D] leading-tight">
                KRESNA MIMIKA
              </h1>
              <p className="text-[10px] text-amber-100 font-medium leading-tight">Sat Intelkam Polres Mimika</p>
            </div>
          </div>
        </div>

        <nav className="p-3 space-y-1 flex-1">
          <button
            onClick={() => setActiveNav('dashboard')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              activeNav === 'dashboard'
                ? 'bg-[#F59E0B] text-[#0B1E3D]'
                : 'text-blue-100 hover:bg-blue-900/60'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Dashboard Utama
          </button>

          <button
            onClick={() => setActiveNav('register')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              activeNav === 'register'
                ? 'bg-[#F59E0B] text-[#0B1E3D]'
                : 'text-blue-100 hover:bg-blue-900/60'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            9 Buku Register
          </button>

          <button
            onClick={() => setActiveNav('rekap')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              activeNav === 'rekap'
                ? 'bg-[#F59E0B] text-[#0B1E3D]'
                : 'text-blue-100 hover:bg-blue-900/60'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            Rekapitulasi & Rekap LI
          </button>

          <button
            onClick={() => setActiveNav('settings')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              activeNav === 'settings'
                ? 'bg-[#F59E0B] text-[#0B1E3D]'
                : 'text-blue-100 hover:bg-blue-900/60'
            }`}
          >
            <Settings className="w-4 h-4" />
            Pengaturan Password
          </button>
        </nav>

        <div className="p-4 border-t border-blue-900/60 text-[11px] text-blue-200 space-y-3">
          <div>
            <p className="font-bold text-[#FCD34D]">E-REGISTER {selectedYear}</p>
            <p className="text-[10px] opacity-80">Total Data: {yearRecords.length} dokumen</p>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-200 hover:text-white border border-rose-500/40 text-xs font-bold transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar / Kunci
          </button>
        </div>
      </aside>

      {/* --- KONTEN UTAMA --- */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-30 shadow-sm">
          <div>
            <h2 className="text-lg font-extrabold text-[#0B1E3D]">
              {activeNav === 'dashboard' && 'Dashboard Utama KRESNA MIMIKA'}
              {activeNav === 'register' && `Buku Register: ${selectedCategory}`}
              {activeNav === 'rekap' && 'Rekapitulasi Otomatis'}
              {activeNav === 'settings' && 'Pengaturan Keamanan & Password'}
            </h2>
            <p className="text-xs text-slate-500">E-Register Sat Intelkam Polres Mimika • Tahun {selectedYear}</p>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#1E3A8A]" />
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
              className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold text-[#0B1E3D] bg-slate-50"
            >
              {years.map(y => (
                <option key={y} value={y}>Tahun {y}</option>
              ))}
            </select>
            <button
              onClick={() => {
                const nextYear = Math.max(...years) + 1;
                const nextYears = [...years, nextYear];
                setYears(nextYears);
                try {
                  localStorage.setItem(STORAGE_YEARS_KEY, JSON.stringify(nextYears));
                } catch {
                  // Abaikan jika gagal
                }
                setSelectedYear(nextYear);
                showToast(`Tahun ${nextYear} berhasil ditambahkan & disimpan!`);
              }}
              className="px-3 py-1.5 rounded-xl bg-[#0B1E3D] text-[#FCD34D] text-xs font-bold hover:bg-[#1E3A8A] transition"
            >
              + Tahun
            </button>
          </div>
        </header>

        {/* Body */}
        <main className="p-6 flex-1 space-y-6 max-w-7xl w-full mx-auto">
          {/* --- DASHBOARD --- */}
          {activeNav === 'dashboard' && (
            <div className="space-y-6">
              {/* Banner Utama Biru & Kuning */}
              <div className="bg-gradient-to-r from-[#0B1E3D] via-[#1E3A8A] to-[#0B1E3D] text-white p-6 rounded-3xl shadow-lg border-b-4 border-[#F59E0B] flex flex-col sm:flex-row items-center gap-5">
                <div className="w-24 h-24 rounded-2xl bg-white/10 p-2 border-2 border-[#F59E0B] flex items-center justify-center shadow shrink-0 overflow-hidden">
                  <img
                    src={logoSatIntelkam}
                    alt="Logo Sat Intelkam"
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = 'https://placehold.co/160x160/0B1E3D/FCD34D?text=SAT+INTELKAM';
                    }}
                  />
                </div>
                <div className="text-center sm:text-left">
                  <span className="inline-block px-3 py-1 rounded-full bg-[#F59E0B] text-[#0B1E3D] text-[10px] font-extrabold uppercase tracking-wider mb-2">
                    E-Register Digital • Tahun {selectedYear}
                  </span>
                  <h2 className="text-2xl font-extrabold text-[#FCD34D] tracking-wide">
                    KRESNA MIMIKA
                  </h2>
                  <p className="text-xs text-blue-100 mt-1">
                    Sistem Pencatatan, Pengarsipan, dan Rekapitulasi Buku Register Sat Intelkam Polres Mimika
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#0B1E3D] text-white p-5 rounded-2xl shadow border-l-4 border-[#F59E0B]">
                  <p className="text-xs text-amber-200 uppercase font-semibold">Total Register {selectedYear}</p>
                  <p className="text-3xl font-extrabold text-[#FCD34D] mt-1">{yearRecords.length}</p>
                </div>
                <div className="bg-[#1E3A8A] text-white p-5 rounded-2xl shadow border-l-4 border-[#F59E0B]">
                  <p className="text-xs text-blue-100 uppercase font-bold">Total LI</p>
                  <p className="text-3xl font-extrabold text-[#FCD34D] mt-1">
                    {yearRecords.filter(r => r.category === 'LI').length}
                  </p>
                </div>
                <div className="bg-[#F59E0B] text-[#0B1E3D] p-5 rounded-2xl shadow border-l-4 border-[#0B1E3D]">
                  <p className="text-xs text-[#0B1E3D] uppercase font-extrabold">Pelapor LI Aktif</p>
                  <p className="text-3xl font-extrabold text-[#0B1E3D] mt-1">{liMatrixByPelaporMonth.length}</p>
                </div>
                <div className="bg-[#FCD34D] text-[#0B1E3D] p-5 rounded-2xl shadow border-l-4 border-[#1E3A8A]">
                  <p className="text-xs text-[#0B1E3D] uppercase font-extrabold">Kategori Buku</p>
                  <p className="text-3xl font-extrabold text-[#0B1E3D] mt-1">9</p>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="text-sm font-extrabold text-[#0B1E3D] mb-4">Ringkasan per Kategori</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                  {CATEGORIES.map(cat => {
                    const count = yearRecords.filter(r => r.category === cat).length;
                    return (
                      <button
                        key={cat}
                        onClick={() => {
                          setSelectedCategory(cat);
                          setActiveNav('register');
                        }}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-[#1E3A8A] text-left transition"
                      >
                        <p className="text-[11px] font-bold text-[#1E3A8A]">{cat}</p>
                        <p className="text-xl font-extrabold text-[#0B1E3D] mt-1">{count}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* --- 9 BUKU REGISTER --- */}
          {activeNav === 'register' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 bg-white p-3 rounded-2xl border border-slate-200 shadow-sm">
                {CATEGORIES.map(cat => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                      selectedCategory === cat
                        ? 'bg-[#0B1E3D] text-[#FCD34D]'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Cari nomor registrasi, perihal, pelapor, atau bidang..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={docUploadInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx,.txt"
                    className="hidden"
                    onChange={handleDocUploadAutoFill}
                  />
                  <button
                    type="button"
                    onClick={() => docUploadInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0B1E3D] font-extrabold text-xs shadow flex items-center gap-2 transition"
                    title="Upload file PDF / Word / TXT untuk dibaca & diisi otomatis"
                  >
                    <Upload className="w-4 h-4" />
                    Upload PDF / Word
                  </button>
                  <button
                    type="button"
                    onClick={openManualModal}
                    className="px-4 py-2 rounded-xl bg-[#0B1E3D] hover:bg-[#1E3A8A] text-[#FCD34D] font-extrabold text-xs shadow flex items-center gap-2 transition"
                    title="Tambah dokumen secara manual"
                  >
                    <Plus className="w-4 h-4" />
                    Input Manual
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAllToStorage}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs shadow flex items-center gap-2 transition"
                    title="Simpan permanen semua data di browser agar tidak hilang saat refresh"
                  >
                    <Save className="w-4 h-4" />
                    Simpan Semua
                  </button>
                  <button
                    type="button"
                    onClick={exportBookRegisterToExcel}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow flex items-center gap-2 transition"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Download Buku
                  </button>
                  <span className="text-xs font-bold text-[#1E3A8A] ml-1">
                    {filteredBookRecords.length} dokumen
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-[#0B1E3D] text-white uppercase">
                        <th className="px-4 py-3 font-bold">No</th>
                        <th className="px-4 py-3 font-bold">Nomor Registrasi</th>
                        <th className="px-4 py-3 font-bold">Tanggal</th>
                        <th className="px-4 py-3 font-bold">Pelapor / Bidang</th>
                        <th className="px-4 py-3 font-bold">Perihal / Tentang</th>
                        <th className="px-4 py-3 font-bold">File</th>
                        <th className="px-4 py-3 font-bold text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredBookRecords.map((item, idx) => {
                        const isEditing = editingRowId === item.id;
                        return (
                          <tr key={item.id} className={isEditing ? 'bg-amber-50/70' : 'hover:bg-blue-50/40'}>
                            <td className="px-4 py-3 font-bold text-slate-500">{idx + 1}</td>
                            <td className="px-4 py-3 font-bold text-[#1E3A8A] whitespace-nowrap">{item.nomorRegistrasi}</td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              {isEditing ? (
                                <input
                                  type="date"
                                  value={editingRowData.tanggalPembuatan}
                                  onChange={(e) => setEditingRowData(prev => ({ ...prev, tanggalPembuatan: e.target.value }))}
                                  className="px-2 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-[#0B1E3D]"
                                />
                              ) : (
                                formatTanggalIndonesia(item.tanggalPembuatan)
                              )}
                            </td>
                            <td className="px-4 py-3">
                              {isEditing ? (
                                <div className="space-y-1.5 min-w-[140px]">
                                  {item.category === 'LI' && (
                                    <input
                                      type="text"
                                      value={editingRowData.pelapor}
                                      onChange={(e) => setEditingRowData(prev => ({ ...prev, pelapor: e.target.value }))}
                                      placeholder="Pelapor..."
                                      className="w-full px-2 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-[#0B1E3D]"
                                    />
                                  )}
                                  {['LI', 'LHK', 'INFOSUS'].includes(item.category) && (
                                    <select
                                      value={editingRowData.bidang}
                                      onChange={(e) => setEditingRowData(prev => ({ ...prev, bidang: e.target.value }))}
                                      className="w-full px-2 py-1 rounded-lg border border-slate-300 text-xs font-semibold bg-white text-[#0B1E3D]"
                                    >
                                      {BIDANG_OPTIONS.map(b => (
                                        <option key={b} value={b}>{b}</option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                              ) : (
                                <>
                                  <div className="font-bold text-[#0B1E3D]">{item.pelapor || '-'}</div>
                                  {item.bidang && <span className="text-[10px] px-2 py-0.5 rounded bg-amber-100 text-[#0B1E3D] font-bold">{item.bidang}</span>}
                                </>
                              )}
                            </td>
                            <td className="px-4 py-3 max-w-md">
                              {isEditing ? (
                                <textarea
                                  rows={2}
                                  value={editingRowData.perihal}
                                  onChange={(e) => setEditingRowData(prev => ({ ...prev, perihal: e.target.value }))}
                                  className="w-full px-2 py-1 rounded-lg border border-slate-300 text-xs text-[#0B1E3D]"
                                />
                              ) : (
                                item.perihal || item.tentang || item.pendahuluan || '-'
                              )}
                            </td>
                            <td className="px-4 py-3 text-emerald-700 font-semibold whitespace-nowrap">
                              {item.fileUrl && item.fileUrl.startsWith('blob:') ? (
                                <a
                                  href={item.fileUrl}
                                  download={item.fileName}
                                  className="underline hover:text-emerald-900"
                                >
                                  {item.fileName}
                                </a>
                              ) : (
                                item.fileName || '-'
                              )}
                            </td>
                            <td className="px-4 py-3 text-center whitespace-nowrap">
                              {isEditing ? (
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleSaveRowEdit(item)}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 shadow transition"
                                    title="Simpan Perubahan"
                                  >
                                    <Save className="w-3.5 h-3.5" />
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingRowId(null)}
                                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 transition"
                                    title="Batal"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditRow(item)}
                                    className="p-1.5 rounded-lg text-[#1E3A8A] hover:bg-blue-100 transition"
                                    title="Edit Item"
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRecord(item.id)}
                                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition"
                                    title="Hapus Dokumen"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* --- HALAMAN REKAPITULASI --- */}
          {activeNav === 'rekap' && (
            <div className="space-y-6">
              {/* Sub-Tab Selector */}
              <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm w-fit">
                <button
                  onClick={() => setRekapSubTab('umum')}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                    rekapSubTab === 'umum'
                      ? 'bg-[#0B1E3D] text-[#FCD34D] shadow'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Rekap Umum (9 Buku Register)
                </button>
                <button
                  onClick={() => setRekapSubTab('li')}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                    rekapSubTab === 'li'
                      ? 'bg-[#0B1E3D] text-[#FCD34D] shadow'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Rekap LI (Pelapor & Rentang Nomor)
                </button>
              </div>

              {rekapSubTab === 'umum' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <div>
                      <h2 className="text-base font-extrabold text-[#0B1E3D]">Rekapitulasi Otomatis Tahun {selectedYear}</h2>
                      <p className="text-xs text-slate-500">Klik angka pada tabel matriks untuk melihat rincian dokumen (drill-down).</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={exportRekapLiToExcel}
                        className="px-4 py-2 rounded-xl bg-[#1E3A8A] text-white font-bold text-xs flex items-center gap-2 hover:bg-[#0B1E3D]"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-[#F59E0B]" />
                        Download Rekap (Excel)
                      </button>
                      <button
                        onClick={() => window.print()}
                        className="px-4 py-2 rounded-xl border border-slate-300 text-[#0B1E3D] font-bold text-xs flex items-center gap-2 hover:bg-slate-50"
                      >
                        <Printer className="w-4 h-4" />
                        Cetak / PDF
                      </button>
                    </div>
                  </div>

                  {/* Matriks Bulanan 9 Buku Register */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="p-4 border-b border-slate-200 bg-slate-50">
                      <h3 className="text-sm font-extrabold text-[#0B1E3D] uppercase">
                        Matriks Rekapitulasi 9 Buku Register Tahun {selectedYear}
                      </h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-center border-collapse">
                        <thead>
                          <tr className="bg-[#0B1E3D] text-white">
                            <th className="px-3 py-3 text-left font-bold whitespace-nowrap">KATEGORI</th>
                            {MONTHS_ID.map(m => (
                              <th key={m} className="px-2 py-3 font-bold">{m.slice(0, 3).toUpperCase()}</th>
                            ))}
                            <th className="px-3 py-3 font-bold bg-[#1E3A8A] text-[#FCD34D]">TOTAL</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {CATEGORIES.map(cat => {
                            const catItems = yearRecords.filter(r => r.category === cat);
                            const counts = MONTHS_ID.map((_, mIdx) =>
                              catItems.filter(r => getMonthFromIso(r.tanggalPembuatan) === mIdx)
                            );
                            return (
                              <tr key={cat} className="hover:bg-slate-50">
                                <td className="px-3 py-2.5 text-left font-bold text-[#0B1E3D] whitespace-nowrap">{cat}</td>
                                {counts.map((items, mIdx) => (
                                  <td key={mIdx} className="px-2 py-2.5">
                                    <button
                                      type="button"
                                      onClick={() => items.length > 0 && setDrillDownModal({
                                        title: `Detail ${cat} — ${MONTHS_ID[mIdx]} ${selectedYear}`,
                                        items
                                      })}
                                      className={`inline-flex items-center justify-center w-6 h-6 rounded font-bold transition ${
                                        items.length > 0
                                          ? 'bg-blue-100 text-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-white cursor-pointer'
                                          : 'text-slate-300 cursor-default'
                                      }`}
                                    >
                                      {items.length}
                                    </button>
                                  </td>
                                ))}
                                <td className="px-3 py-2.5 font-extrabold bg-amber-50 text-[#0B1E3D]">{catItems.length}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* --- SUB-TAB REKAP LI (PELAPOR & RENTANG NOMOR) --- */}
              {rekapSubTab === 'li' && (
                <div className="space-y-6">
                  {/* Panel Filter Rentang Nomor & Bulan */}
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-extrabold text-[#0B1E3D]">Rekap LI — Pelapor & Rentang Nomor Register</h2>
                        <p className="text-xs text-slate-500">
                          Filter berdasarkan rentang nomor urut (contoh: 1 s.d. 100) dan/atau bulan pada tahun {selectedYear}.
                        </p>
                      </div>
                      <button
                        onClick={exportRekapLiToExcel}
                        className="px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0B1E3D] font-extrabold text-xs shadow flex items-center gap-2 transition"
                      >
                        <FileSpreadsheet className="w-4 h-4" />
                        Download Rekap LI (Excel)
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2 border-t border-slate-100 items-end">
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Dari No.</label>
                        <input
                          type="number"
                          min="1"
                          value={liRangeFrom}
                          onChange={(e) => setLiRangeFrom(Math.max(1, parseInt(e.target.value, 10) || 1))}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold text-[#0B1E3D]"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Sampai No.</label>
                        <input
                          type="number"
                          min="1"
                          value={liRangeTo}
                          onChange={(e) => setLiRangeTo(Math.max(1, parseInt(e.target.value, 10) || 100))}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold text-[#0B1E3D]"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Filter Bulan</label>
                        <select
                          value={liFilterMonth}
                          onChange={(e) => setLiFilterMonth(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold bg-white text-[#0B1E3D]"
                        >
                          <option value="ALL">Semua Bulan ({selectedYear})</option>
                          {MONTHS_ID.map((m, idx) => (
                            <option key={m} value={idx}>{m} {selectedYear}</option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-5 flex flex-wrap gap-2">
                        <button
                          onClick={() => { setLiRangeFrom(1); setLiRangeTo(50); }}
                          className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                            liRangeFrom === 1 && liRangeTo === 50
                              ? 'bg-[#1E3A8A] text-[#FCD34D] border-[#1E3A8A]'
                              : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          1–50
                        </button>
                        <button
                          onClick={() => { setLiRangeFrom(1); setLiRangeTo(100); }}
                          className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                            liRangeFrom === 1 && liRangeTo === 100
                              ? 'bg-[#1E3A8A] text-[#FCD34D] border-[#1E3A8A]'
                              : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          1–100
                        </button>
                        <button
                          onClick={() => { setLiRangeFrom(101); setLiRangeTo(200); }}
                          className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                            liRangeFrom === 101 && liRangeTo === 200
                              ? 'bg-[#1E3A8A] text-[#FCD34D] border-[#1E3A8A]'
                              : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          101–200
                        </button>
                        <button
                          onClick={() => { setLiRangeFrom(1); setLiRangeTo(999); setLiFilterMonth('ALL'); }}
                          className="px-3 py-2 rounded-xl text-xs font-bold border bg-amber-50 text-[#0B1E3D] border-[#F59E0B] hover:bg-amber-100 transition"
                        >
                          Semua
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 3 KPI Ringkasan */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-[#0B1E3D] text-white p-5 rounded-2xl shadow border-l-4 border-[#F59E0B]">
                      <p className="text-xs text-blue-200 font-semibold uppercase">Total LI dalam Filter</p>
                      <p className="text-3xl font-extrabold text-[#FCD34D] mt-1">{filteredLiForRekap.length}</p>
                      <p className="text-[11px] text-blue-200 mt-1">
                        Rentang No. {liRangeFrom}–{liRangeTo} • {liFilterMonth === 'ALL' ? 'Semua Bulan' : MONTHS_ID[parseInt(liFilterMonth, 10)]}
                      </p>
                    </div>
                    <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
                      <div className="flex items-center justify-between">
                        <p className="text-xs text-[#1E3A8A] font-bold uppercase">Jumlah Pelapor Unik</p>
                        <Users className="w-4 h-4 text-[#1E3A8A]" />
                      </div>
                      <p className="text-3xl font-extrabold text-[#0B1E3D] mt-1">{liPelaporSummary.length}</p>
                      <p className="text-[11px] text-slate-500 mt-1">Personel / kode pelapor aktif</p>
                    </div>
                    <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 border-l-4 border-l-[#1E3A8A]">
                      <div className="flex items-center justify-between">
                        <p className="text-xs text-[#1E3A8A] font-bold uppercase">Pelapor Teraktif</p>
                        <Award className="w-4 h-4 text-[#F59E0B]" />
                      </div>
                      <p className="text-lg font-extrabold text-[#0B1E3D] mt-1 truncate">
                        {liTopPelapor ? liTopPelapor.pelapor : '-'}
                      </p>
                      <p className="text-xs font-bold text-[#D97706] mt-1">
                        {liTopPelapor ? `${liTopPelapor.count} Laporan Informasi (${liTopPelapor.percentage}%)` : 'Tidak ada data'}
                      </p>
                    </div>
                  </div>

                  {/* Tabel Rekap Pelapor */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="p-4 border-b border-slate-200 bg-slate-50">
                      <h3 className="text-sm font-extrabold text-[#0B1E3D] uppercase">Tabel Rekap Pelapor Berdasarkan Filter Aktif</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead>
                          <tr className="bg-[#0B1E3D] text-white uppercase">
                            <th className="px-4 py-3 font-bold w-12">No</th>
                            <th className="px-4 py-3 font-bold">Nama / Kode Pelapor</th>
                            <th className="px-4 py-3 font-bold text-center">Jumlah LI</th>
                            <th className="px-4 py-3 font-bold text-center">Persentase (%)</th>
                            <th className="px-4 py-3 font-bold">Daftar Nomor Register</th>
                            <th className="px-4 py-3 font-bold text-center">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {liPelaporSummary.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                                Tidak ada data LI pada rentang nomor dan bulan yang dipilih.
                              </td>
                            </tr>
                          ) : (
                            liPelaporSummary.map((row, idx) => (
                              <tr key={row.pelapor} className="hover:bg-blue-50/40 transition">
                                <td className="px-4 py-3 font-bold text-slate-500">{idx + 1}</td>
                                <td className="px-4 py-3 font-extrabold text-[#0B1E3D] whitespace-nowrap">{row.pelapor}</td>
                                <td className="px-4 py-3 text-center">
                                  <span className="px-2.5 py-1 rounded-full bg-[#1E3A8A] text-[#FCD34D] font-bold">{row.count}</span>
                                </td>
                                <td className="px-4 py-3 text-center font-bold text-slate-700">{row.percentage}%</td>
                                <td className="px-4 py-3">
                                  <div className="flex flex-wrap gap-1">
                                    {row.items.map(it => (
                                      <span
                                        key={it.id}
                                        title={it.nomorRegistrasi}
                                        className="px-2 py-0.5 rounded-md bg-amber-100 text-[#0B1E3D] font-bold text-[10px]"
                                      >
                                        #{String(it.seqNum).padStart(2, '0')}
                                      </span>
                                    ))}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-center">
                                  <button
                                    onClick={() => setDrillDownModal({
                                      title: `Detail LI — ${row.pelapor} (No. ${liRangeFrom}–${liRangeTo})`,
                                      items: row.items
                                    })}
                                    className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] hover:bg-[#0B1E3D] text-white font-bold text-[11px] whitespace-nowrap"
                                  >
                                    Lihat Detail
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Tabel Matriks Pelapor x Bulan */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="p-4 border-b border-slate-200 bg-slate-50">
                      <h3 className="text-sm font-extrabold text-[#0B1E3D] uppercase">Matriks Pelapor × Bulan (Buku LI Tahun {selectedYear})</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-center border-collapse">
                        <thead>
                          <tr className="bg-[#0B1E3D] text-white">
                            <th className="px-3 py-3 text-left font-bold whitespace-nowrap">PELAPOR</th>
                            {MONTHS_ID.map(m => (
                              <th key={m} className="px-2 py-3 font-bold">{m.slice(0, 3).toUpperCase()}</th>
                            ))}
                            <th className="px-3 py-3 font-bold bg-[#1E3A8A] text-[#FCD34D]">TOTAL</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {liMatrixByPelaporMonth.map(row => (
                            <tr key={row.pelapor} className="hover:bg-slate-50">
                              <td className="px-3 py-2.5 text-left font-bold text-[#0B1E3D] whitespace-nowrap">{row.pelapor}</td>
                              {row.rowCounts.map((cnt, mIdx) => (
                                <td key={mIdx} className="px-2 py-2.5">
                                  <span className={`inline-flex items-center justify-center w-6 h-6 rounded font-bold ${cnt > 0 ? 'bg-blue-100 text-[#1E3A8A]' : 'text-slate-300'}`}>
                                    {cnt}
                                  </span>
                                </td>
                              ))}
                              <td className="px-3 py-2.5 font-extrabold bg-amber-50 text-[#0B1E3D]">{row.total}</td>
                            </tr>
                          ))}
                          <tr className="bg-slate-100 font-extrabold text-[#0B1E3D]">
                            <td className="px-3 py-2.5 text-left">TOTAL PER BULAN</td>
                            {MONTHS_ID.map((_, mIdx) => {
                              const colTotal = liMatrixByPelaporMonth.reduce((sum, r) => sum + r.rowCounts[mIdx], 0);
                              return <td key={mIdx} className="px-2 py-2.5">{colTotal}</td>;
                            })}
                            <td className="px-3 py-2.5 bg-[#0B1E3D] text-[#FCD34D]">
                              {liMatrixByPelaporMonth.reduce((sum, r) => sum + r.total, 0)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* --- HALAMAN PENGATURAN / GANTI PASSWORD --- */}
          {activeNav === 'settings' && (
            <div className="max-w-lg mx-auto space-y-6">
              {/* Upload / Ganti Logo Sat Intelkam */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="bg-[#0B1E3D] text-white p-5 border-b-4 border-[#F59E0B] flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#F59E0B] text-[#0B1E3D] flex items-center justify-center">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold uppercase text-[#FCD34D]">Logo Sat Intelkam</h3>
                    <p className="text-[11px] text-blue-200">Unggah file logo resmi (`sat ik_2.png`) agar tampil permanen.</p>
                  </div>
                </div>
                <div className="p-6 flex items-center gap-4">
                  <div className="w-20 h-20 rounded-2xl bg-[#0B1E3D] p-2 border-2 border-[#F59E0B] flex items-center justify-center shrink-0 overflow-hidden">
                    <img
                      src={logoSatIntelkam}
                      alt="Preview Logo"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = 'https://placehold.co/120x120/0B1E3D/FCD34D?text=LOGO';
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          const dataUrl = reader.result;
                          setLogoSatIntelkam(dataUrl);
                          try {
                            localStorage.setItem(STORAGE_LOGO_KEY, dataUrl);
                          } catch {
                            // Abaikan jika penyimpanan penuh
                          }
                          showToast('Logo Sat Intelkam berhasil diperbarui!');
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="px-4 py-2 rounded-xl bg-[#1E3A8A] hover:bg-[#0B1E3D] text-[#FCD34D] text-xs font-extrabold transition"
                    >
                      Pilih / Ganti File Logo
                    </button>
                    <p className="text-[11px] text-slate-500">Format: PNG / JPG. Otomatis tampil di Login & Dashboard.</p>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="bg-[#0B1E3D] text-white p-5 border-b-4 border-[#F59E0B] flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#F59E0B] text-[#0B1E3D] flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold uppercase text-[#FCD34D]">Ganti Password Akses</h3>
                  <p className="text-[11px] text-blue-200">Wajib memasukkan password sebelumnya untuk verifikasi.</p>
                </div>
              </div>

              <form onSubmit={handleChangePassword} className="p-6 space-y-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Password Sebelumnya (Wajib)
                  </label>
                  <input
                    type="password"
                    value={oldPasswordInput}
                    onChange={(e) => {
                      setOldPasswordInput(e.target.value);
                      setPwdChangeError('');
                    }}
                    placeholder="Masukkan password saat ini..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1E3D]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Password Baru
                  </label>
                  <input
                    type="password"
                    value={newPasswordInput}
                    onChange={(e) => {
                      setNewPasswordInput(e.target.value);
                      setPwdChangeError('');
                    }}
                    placeholder="Minimal 4 karakter..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1E3D]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Konfirmasi Password Baru
                  </label>
                  <input
                    type="password"
                    value={confirmPasswordInput}
                    onChange={(e) => {
                      setConfirmPasswordInput(e.target.value);
                      setPwdChangeError('');
                    }}
                    placeholder="Ulangi password baru..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1E3D]"
                    required
                  />
                </div>

                {pwdChangeError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{pwdChangeError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-[#1E3A8A] hover:bg-[#0B1E3D] text-[#FCD34D] font-extrabold text-sm shadow transition"
                >
                  Simpan Password Baru
                </button>
              </form>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* --- MODAL DRILL-DOWN REKAP --- */}
      {drillDownModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-hidden flex flex-col">
            <div className="bg-[#0B1E3D] text-white p-5 flex items-center justify-between border-b-4 border-[#F59E0B]">
              <h3 className="font-extrabold text-sm">{drillDownModal.title} ({drillDownModal.items.length})</h3>
              <button onClick={() => setDrillDownModal(null)} className="text-blue-200 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              {drillDownModal.items.map(item => (
                <div key={item.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <span className="font-bold text-xs text-[#1E3A8A]">{item.nomorRegistrasi}</span>
                    <div className="flex items-center gap-2">
                      {item.bidang && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-[#0B1E3D] text-[10px] font-bold">{item.bidang}</span>
                      )}
                      <span className="text-[11px] text-slate-500">{formatTanggalIndonesia(item.tanggalPembuatan)}</span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-700">{item.perihal || item.tentang || item.pendahuluan}</p>
                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">Pelapor: <strong className="text-[#0B1E3D]">{item.pelapor || '-'}</strong></span>
                    <span className="text-emerald-700 font-semibold">File: {item.fileName || 'Tersedia'}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* --- MODAL PRATINJAU UPLOAD PDF/WORD AUTO-FILL & INPUT MANUAL --- */}
      {entryModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-hidden flex flex-col border-2 border-[#F59E0B]">
            <div className="bg-[#0B1E3D] text-white p-5 flex items-center justify-between border-b-4 border-[#F59E0B]">
              <div>
                <h3 className="font-extrabold text-sm text-[#FCD34D] uppercase">
                  {entryModal.mode === 'autofill'
                    ? `Auto-Fill Dokumen — ${entryModal.category}`
                    : `Input Manual — ${entryModal.category}`}
                </h3>
                {entryModal.fileName && (
                  <p className="text-[11px] text-amber-100 mt-0.5 truncate max-w-md">
                    File: {entryModal.fileName}
                  </p>
                )}
              </div>
              <button onClick={() => setEntryModal(null)} className="text-blue-200 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="p-5 overflow-y-auto space-y-4">
              {entryModal.mode === 'autofill' && (
                <div className="p-3 rounded-xl bg-amber-50 border border-[#F59E0B] text-xs text-[#0B1E3D] font-semibold">
                  Kolom di bawah telah terisi otomatis dari file <strong>{entryModal.fileName}</strong>. Silakan periksa atau koreksi sebelum menyimpan.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Nomor Registrasi (Otomatis Aplikasi)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={entryModal.formData.nomorRegistrasi}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-100 text-xs font-bold text-[#1E3A8A] cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Tanggal Pembuatan
                  </label>
                  <input
                    type="date"
                    required
                    value={entryModal.formData.tanggalPembuatan}
                    onChange={(e) => {
                      const newDate = e.target.value;
                      const updatedAutoNo = generateAutoRegNumber(entryModal.category, selectedYear, newDate, records);
                      setEntryModal(prev => ({
                        ...prev,
                        formData: {
                          ...prev.formData,
                          tanggalPembuatan: newDate,
                          nomorRegistrasi: updatedAutoNo
                        }
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-[#0B1E3D]"
                  />
                </div>
              </div>

              {entryModal.category === 'LI' && (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Pelapor
                  </label>
                  <input
                    type="text"
                    required
                    value={entryModal.formData.pelapor}
                    onChange={(e) => setEntryModal(prev => ({
                      ...prev,
                      formData: { ...prev.formData, pelapor: e.target.value }
                    }))}
                    placeholder="Nama / Kode Pelapor..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-[#0B1E3D]"
                  />
                </div>
              )}

              {['LI', 'LHK', 'INFOSUS'].includes(entryModal.category) && (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Bidang
                  </label>
                  <select
                    value={entryModal.formData.bidang}
                    onChange={(e) => setEntryModal(prev => ({
                      ...prev,
                      formData: { ...prev.formData, bidang: e.target.value }
                    }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white text-[#0B1E3D]"
                  >
                    {BIDANG_OPTIONS.map(b => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
              )}

              {['LI', 'LHK', 'INFOSUS', 'TELAHAAN', 'NOTA DINAS', 'SURAT KELUAR'].includes(entryModal.category) && (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Perihal
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={entryModal.formData.perihal}
                    onChange={(e) => setEntryModal(prev => ({
                      ...prev,
                      formData: { ...prev.formData, perihal: e.target.value }
                    }))}
                    placeholder="Tuliskan perihal dokumen..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-[#0B1E3D]"
                  />
                </div>
              )}

              {['KIRKAT', 'KIRSUS'].includes(entryModal.category) && (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Tentang
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={entryModal.formData.tentang}
                    onChange={(e) => setEntryModal(prev => ({
                      ...prev,
                      formData: { ...prev.formData, tentang: e.target.value }
                    }))}
                    placeholder="Tuliskan tentang perkiraan keadaan..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-[#0B1E3D]"
                  />
                </div>
              )}

              {entryModal.category === 'LAPHAR' && (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Pendahuluan
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={entryModal.formData.pendahuluan}
                    onChange={(e) => setEntryModal(prev => ({
                      ...prev,
                      formData: { ...prev.formData, pendahuluan: e.target.value }
                    }))}
                    placeholder="Tuliskan poin-poin pendahuluan Laporan Harian..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-[#0B1E3D]"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEntryModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0B1E3D] hover:bg-[#1E3A8A] text-[#FCD34D] text-xs font-extrabold flex items-center gap-2 shadow transition"
                >
                  <Save className="w-4 h-4" />
                  Simpan ke Buku Register
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- TOAST NOTIFIKASI --- */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-xl bg-[#0B1E3D] text-white border-l-4 border-[#F59E0B] text-xs font-bold">
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#FCD34D]" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
