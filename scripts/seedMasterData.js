/**
 * @file seedMasterData.js
 * @description Idempotent Master Data Migration and Seeding CLI for NagarMitra AI.
 *
 * Imports verified Tamil Nadu administrative hierarchy, departments,
 * categories, and SLA configurations into Cloud Firestore with:
 * - Deterministic document IDs (prevents duplicate records)
 * - Non-destructive merge updates (never drops or overwrites historical complaints)
 * - Safe dry-run and local-store fallback
 */

import { masterDataService } from '../src/services/firebase/masterDataService.js';

async function main() {
  console.log('[SeedMasterData] Starting idempotent master data migration...');
  try {
    const result = await masterDataService.seedMasterData();
    console.log('[SeedMasterData] Migration completed successfully:');
    console.log(JSON.stringify(result, null, 2));
  } catch (err) {
    console.error('[SeedMasterData] Migration failed:', err);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('seedMasterData.js')) {
  main();
}

export { main as runMasterDataSeed };
