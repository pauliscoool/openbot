import type { SuccessCriterion } from '@openbot/shared';
import type { ComputeProvider } from '@openbot/vm-runtime';

export interface VerificationResult {
  passed: boolean;
  checks: { criterion: SuccessCriterion; ok: boolean; detail: string }[];
}

export async function verifyCriteria(
  vm: ComputeProvider,
  vmId: string,
  criteria: SuccessCriterion[],
): Promise<VerificationResult> {
  const checks = [];
  for (const criterion of criteria) {
    if (criterion.type === 'file_exists') {
      try {
        await vm.readFile(vmId, criterion.path);
        checks.push({ criterion, ok: true, detail: `Found ${criterion.path}` });
      } catch {
        checks.push({ criterion, ok: false, detail: `Missing ${criterion.path}` });
      }
    } else if (criterion.type === 'http') {
      try {
        const res = await fetch(criterion.url, { redirect: 'manual' });
        const ok = res.status === criterion.status;
        checks.push({ criterion, ok, detail: `HTTP ${res.status}` });
      } catch (err) {
        checks.push({ criterion, ok: false, detail: String(err) });
      }
    } else {
      const result = await vm.exec(vmId, { command: criterion.command, timeoutMs: 120000 });
      checks.push({
        criterion,
        ok: result.exitCode === 0,
        detail: result.stdout.slice(0, 500) || result.stderr.slice(0, 500),
      });
    }
  }
  return { passed: checks.every((c) => c.ok), checks };
}
