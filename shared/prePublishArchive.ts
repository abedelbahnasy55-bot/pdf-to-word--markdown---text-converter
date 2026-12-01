export interface PrePublishDocumentRecord {
  historicalKey: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  operation: string;
  status: 'completed';
  pagesCount: number;
  wordsCount: number;
  charsCount: number;
  extractionMethod: string;
  durationMs: number;
  startedAt: number;
  completedAt: number;
}

export interface PrePublishArchiveSummary {
  totalFiles: number;
  totalPages: number;
  totalWords: number;
  totalChars: number;
  totalBytes: number;
  totalDurationMs: number;
  avgPagesPerFile: number;
  avgDurationMs: number;
}

export const PRE_PUBLISH_CLIENT_ID = 'pre_publish_archive';
export const PRE_PUBLISH_DISPLAY_NAME = 'أرشيف ما قبل النشر';
export const PRE_PUBLISH_DEVICE_LABEL = 'سجل التحويلات قبل النشر';
export const PRE_PUBLISH_ANONYMIZED_IP = 'pre-publish';

/**
 * Baseline snapshot of verified real user documents converted on the platform
 * prior to Cloud Run publishing (excludes synthetic smoke-test files and strips
 * any private network identifiers). Deduplicated automatically against live logs.
 */
export const PRE_PUBLISH_ARCHIVE_RECORDS: readonly PrePublishDocumentRecord[] = [
  {
    historicalKey: 'prepub_fatih_allah_74',
    fileName: 'فتح الله مقسم_٢٠٢٦٠٨٢٣_٠٢٠٣.pdf',
    fileSize: 3_105_278,
    mimeType: 'application/pdf',
    operation: 'background-job',
    status: 'completed',
    pagesCount: 74,
    wordsCount: 16_652,
    charsCount: 143_491,
    extractionMethod: 'direct_digital_extraction',
    durationMs: 12_834,
    startedAt: 1_795_807_516_398,
    completedAt: 1_795_807_529_248,
  },
  {
    historicalKey: 'prepub_nahw_2022_d2_16',
    fileName: 'نحو_2022_دور2_أدبي_تربية_يالا_نذاكري_يالا.pdf',
    fileSize: 856_132,
    mimeType: 'application/pdf',
    operation: 'historical-browser-import',
    status: 'completed',
    pagesCount: 16,
    wordsCount: 1_339,
    charsCount: 5_937,
    extractionMethod: 'client_historical',
    durationMs: 12_205,
    startedAt: 1_795_529_705_232,
    completedAt: 1_795_529_717_437,
  },
  {
    historicalKey: 'prepub_nahw_adabi_93',
    fileName: 'النحو_أدبي_1992-2022_دور1_دور2_أزهر_أبوأحمد_النحوي_archive.pdf',
    fileSize: 3_432_762,
    mimeType: 'application/pdf',
    operation: 'historical-browser-import',
    status: 'completed',
    pagesCount: 93,
    wordsCount: 8_967,
    charsCount: 62_037,
    extractionMethod: 'client_historical',
    durationMs: 25_779,
    startedAt: 1_795_529_655_183,
    completedAt: 1_795_529_680_962,
  },
  {
    historicalKey: 'prepub_nahw_ilmi_167',
    fileName: 'النحو_1992-2022_دور1_دور2_علمي_أزهر_أبوأحمد_النحوي_archive.pdf',
    fileSize: 5_507_982,
    mimeType: 'application/pdf',
    operation: 'historical-browser-import',
    status: 'completed',
    pagesCount: 167,
    wordsCount: 17_636,
    charsCount: 115_574,
    extractionMethod: 'client_historical',
    durationMs: 46_617,
    startedAt: 1_795_529_629_263,
    completedAt: 1_795_529_675_880,
  },
  {
    historicalKey: 'prepub_nahw_2017_ilmi_16',
    fileName: 'النحو_2017_دور1_دور2_علمي_أزهر_بوابةمولانا_archive.pdf',
    fileSize: 793_469,
    mimeType: 'application/pdf',
    operation: 'historical-browser-import',
    status: 'completed',
    pagesCount: 16,
    wordsCount: 1_220,
    charsCount: 7_007,
    extractionMethod: 'client_historical',
    durationMs: 4_623,
    startedAt: 1_795_529_464_619,
    completedAt: 1_795_529_469_242,
  },
  {
    historicalKey: 'prepub_nahw_2017_nhwe_16',
    fileName: 'النحو_2017_د1_أزهر_azhry_archive_nhwe.pdf',
    fileSize: 2_072_842,
    mimeType: 'application/pdf',
    operation: 'historical-browser-import',
    status: 'completed',
    pagesCount: 16,
    wordsCount: 72,
    charsCount: 736,
    extractionMethod: 'client_historical',
    durationMs: 6_473,
    startedAt: 1_795_529_459_986,
    completedAt: 1_795_529_466_459,
  },
  {
    historicalKey: 'prepub_nahw_2017_nhwa_16',
    fileName: 'النحو_2017_د1_أزهر_azhry_archive_nhwa.pdf',
    fileSize: 2_005_770,
    mimeType: 'application/pdf',
    operation: 'historical-browser-import',
    status: 'completed',
    pagesCount: 16,
    wordsCount: 72,
    charsCount: 736,
    extractionMethod: 'client_historical',
    durationMs: 6_984,
    startedAt: 1_795_529_453_504,
    completedAt: 1_795_529_460_488,
  },
  {
    historicalKey: 'prepub_nahw_layali_49',
    fileName: 'النحو_ليالي_الامتحان_أزهر_archive_20250620.pdf',
    fileSize: 2_373_001,
    mimeType: 'application/pdf',
    operation: 'historical-browser-import',
    status: 'completed',
    pagesCount: 49,
    wordsCount: 6_954,
    charsCount: 34_972,
    extractionMethod: 'client_historical',
    durationMs: 22_225,
    startedAt: 1_795_529_446_455,
    completedAt: 1_795_529_468_680,
  },
  {
    historicalKey: 'prepub_nahw_2017_adabi_18',
    fileName: 'النحو_2017_دور1_دور2_أدبي_أزهر_بوابةمولانا_archive.pdf',
    fileSize: 578_460,
    mimeType: 'application/pdf',
    operation: 'historical-browser-import',
    status: 'completed',
    pagesCount: 18,
    wordsCount: 1_078,
    charsCount: 6_604,
    extractionMethod: 'client_historical',
    durationMs: 10_419,
    startedAt: 1_795_529_424_218,
    completedAt: 1_795_529_434_637,
  },
  {
    historicalKey: 'prepub_morshed_135_308_174',
    fileName: 'بوكليت_المرشد_ادب_ونصوص_3ث_2026_135_308.pdf',
    fileSize: 10_067_604,
    mimeType: 'application/pdf',
    operation: 'historical-batch-import',
    status: 'completed',
    pagesCount: 174,
    wordsCount: 40_546,
    charsCount: 242_432,
    extractionMethod: 'client_batch_session',
    durationMs: 1_166_134,
    startedAt: 1_794_870_928_648,
    completedAt: 1_794_872_094_782,
  },
  {
    historicalKey: 'prepub_morshed_full_352',
    fileName: 'بوكليت_المرشد_ادب_ونصوص_3ث_2026.pdf',
    fileSize: 20_446_616,
    mimeType: 'application/pdf',
    operation: 'historical-batch-import',
    status: 'completed',
    pagesCount: 352,
    wordsCount: 2_661,
    charsCount: 22_251,
    extractionMethod: 'client_batch_session',
    durationMs: 361_739,
    startedAt: 1_794_869_762_425,
    completedAt: 1_794_870_124_164,
  },
  {
    historicalKey: 'prepub_adab_ilmi_35',
    fileName: 'تجميعات_الأدب_القسم_العلمي (2).pdf',
    fileSize: 1_417_544,
    mimeType: 'application/pdf',
    operation: 'historical-browser-import',
    status: 'completed',
    pagesCount: 35,
    wordsCount: 8_777,
    charsCount: 47_977,
    extractionMethod: 'client_historical',
    durationMs: 781_911,
    startedAt: 1_794_852_289_500,
    completedAt: 1_794_853_071_411,
  },
  {
    historicalKey: 'prepub_fiqh_shafii_12',
    fileName: 'ملزمة الفقه الشافعي3- الترم الأول 3ث.pdf',
    fileSize: 1_078_563,
    mimeType: 'application/pdf',
    operation: 'historical-batch-import',
    status: 'completed',
    pagesCount: 12,
    wordsCount: 7_807,
    charsCount: 40_680,
    extractionMethod: 'client_batch_session',
    durationMs: 145_325,
    startedAt: 1_794_760_736_371,
    completedAt: 1_794_760_881_696,
  },
];

export function isMatchingPrePublishRecord(
  candidate: {
    historicalKey?: string;
    fileName?: string;
    pagesCount?: number;
    startedAt?: number;
  },
  baseline: PrePublishDocumentRecord
): boolean {
  if (candidate.historicalKey && candidate.historicalKey === baseline.historicalKey) {
    return true;
  }
  const sameName = (candidate.fileName || '').trim() === baseline.fileName;
  const samePages = Number(candidate.pagesCount || 0) === baseline.pagesCount;
  const closeTimestamp =
    typeof candidate.startedAt === 'number' &&
    Math.abs(candidate.startedAt - baseline.startedAt) < 180_000;
  return sameName && samePages && closeTimestamp;
}

export function getPrePublishArchiveSummary(): PrePublishArchiveSummary {
  const totalFiles = PRE_PUBLISH_ARCHIVE_RECORDS.length;
  let totalPages = 0;
  let totalWords = 0;
  let totalChars = 0;
  let totalBytes = 0;
  let totalDurationMs = 0;

  for (const rec of PRE_PUBLISH_ARCHIVE_RECORDS) {
    totalPages += rec.pagesCount;
    totalWords += rec.wordsCount;
    totalChars += rec.charsCount;
    totalBytes += rec.fileSize;
    totalDurationMs += rec.durationMs;
  }

  return {
    totalFiles,
    totalPages,
    totalWords,
    totalChars,
    totalBytes,
    totalDurationMs,
    avgPagesPerFile: totalFiles > 0 ? Math.round((totalPages / totalFiles) * 10) / 10 : 0,
    avgDurationMs: totalFiles > 0 ? Math.round(totalDurationMs / totalFiles) : 0,
  };
}
