import { invoiceService } from '../src/services/invoice.service';

async function main() {
  const result = await invoiceService.generateUpcoming();
  console.log('generate:', JSON.stringify(result));
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
