/**
 * Fizik benchmark'larını çalıştırır: `npm run bench`
 *
 * Grafikten tamamen bağımsızdır (MASTER_PROMPT §16): Node içinde, tarayıcı ve
 * GPU olmadan çalışır.
 */
import { arch, cpus, platform, release } from 'node:os';
import { formatResults, runCase } from './harness.ts';
import { invariantCases } from '../bench/invariants.bench.ts';
import { rigidBodyCases } from '../bench/rigid-body.bench.ts';
import { powertrainCases } from '../bench/powertrain.bench.ts';
import { vehicleCases } from '../bench/vehicle.bench.ts';
import { nodeBeamCases } from '../bench/node-beam.bench.ts';

const suites = [
  { title: 'NaN/Inf durum denetimi', cases: invariantCases() },
  { title: 'Rijit cisim adımı', cases: rigidBodyCases() },
  { title: 'Motor ve aktarma organı', cases: powertrainCases() },
  { title: 'Araç (süspansiyon + lastik + aktarma, birleşik çözücü)', cases: vehicleCases() },
  { title: 'Node-beam deformasyon katmanı (Aşama 9)', cases: nodeBeamCases() },
];

const cpu = cpus()[0]?.model ?? 'bilinmiyor';
console.log(`Node ${process.version} | ${platform()} ${release()} ${arch()} | ${cpu} (${cpus().length} mantıksal çekirdek)`);
console.log(`Tarih: ${new Date().toISOString()}\n`);

for (const suite of suites) {
  console.log(`## ${suite.title}`);
  console.log(formatResults(suite.cases.map((c) => runCase(c))));
  console.log('');
}
