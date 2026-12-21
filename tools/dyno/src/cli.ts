/**
 * `npm run dyno` — sentetik motorun dyno eğrisi ve kaymasız hızlanma koşusu.
 * Sonuçlar SENTETİK verinin sonuçlarıdır; bir aracın performansı değildir.
 */
import { ISA_SEA_LEVEL } from '@ccs/physics-core';
import { accelerationRun, peak, radToRpm, rpmToRad, steadyDynoSweep, syntheticDrivetrain, syntheticEngine, syntheticRoadLoad, timeDomainDynoPoint } from './index.ts';

const engine = syntheticEngine();
const rpms = [1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6500, 7000, 7500];
const pts = steadyDynoSweep(engine, ISA_SEA_LEVEL, rpms.map(rpmToRad));

console.log(`# Motor dinamometresi — ${engine.name} (SENTETİK), ISA deniz seviyesi, tam gaz\n`);
console.log('  rpm   tork N·m   güç kW   BMEP bar   BSFC g/kWh   p_m kPa   λ     zaman-adımlı tork');
for (const p of pts) {
  const td = timeDomainDynoPoint(engine, ISA_SEA_LEVEL, p.omega, 1);
  console.log(
    `${radToRpm(p.omega).toFixed(0).padStart(5)}   ${p.torque.toFixed(1).padStart(8)}   ${(p.power / 1e3).toFixed(1).padStart(6)}   ${(p.bmep / 1e5).toFixed(2).padStart(8)}   ${(p.bsfc * 3.6e9).toFixed(0).padStart(10)}   ${(p.manifoldPressure / 1e3).toFixed(1).padStart(7)}   ${p.lambda.toFixed(2)}  ${td.toFixed(1).padStart(10)}`,
  );
}
const pt = peak(pts, 'torque'), pp = peak(pts, 'power');
console.log(`\nEn yüksek tork: ${pt.torque.toFixed(1)} N·m @ ${radToRpm(pt.omega).toFixed(0)} rpm`);
console.log(`En yüksek güç:  ${(pp.power / 1e3).toFixed(1)} kW @ ${radToRpm(pp.omega).toFixed(0)} rpm (ızgara çözünürlüğünde)`);

const run = accelerationRun(engine, syntheticDrivetrain(), syntheticRoadLoad(), {
  launchSpeed: rpmToRad(3500), clutchRelease: 0.6, shiftSpeed: rpmToRad(7200), shiftTime: 0.25,
});
console.log('\n# Kaymasız hızlanma (LASTİK MODELİ YOK — test düzeneği, performans iddiası değil)');
console.log(`0–100 km/h: ${run.timeTo100.toFixed(2)} s | çeyrek mil: ${run.quarterMileTime.toFixed(2)} s | 30 s sonunda ${(run.samples.at(-1)!.speed * 3.6).toFixed(1)} km/h | yakıt ${(run.fuelUsed * 1000).toFixed(0)} g`);
