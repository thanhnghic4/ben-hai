import { Controller, Get } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Public } from '../../common/public.decorator';

/**
 * ════════════════════════════════════════════════════════════════
 *  TWO PROBES, AND THEY MUST STAY SEPARATE
 * ════════════════════════════════════════════════════════════════
 *
 * See decision #10 in the README. The database is allowed to sleep: Neon's
 * free tier suspends after 5 minutes of inactivity and that window cannot be
 * configured. This app is idle 167 hours a week, so the database is asleep
 * essentially every time nobody is looking.
 *
 * If the platform health check queried the database, then on a sleeping
 * database the check would time out, the platform would judge the machine
 * unhealthy and restart it, the fresh machine would query the sleeping
 * database again — a RESTART LOOP, arriving precisely on Sunday morning
 * after a week of idleness.
 *
 * So:
 *   /health  never touches the database  → this is what the platform probes
 *   /ready   touches the database        → humans only, for diagnosis
 *
 * Never point a platform health check at /ready.
 */
@Controller()
export class HealthController {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Liveness: is the process up? No I/O, no dependencies, always fast. */
  @Public()
  @Get('health')
  health() {
    return { status: 'ok', uptimeSeconds: Math.round(process.uptime()) };
  }

  /**
   * Diagnosis only: is the database reachable, and how long did it take to
   * answer? A slow first response is expected and healthy — it means Neon
   * was asleep and has just woken up.
   */
  @Public()
  @Get('ready')
  async ready() {
    const startedAt = Date.now();
    try {
      await this.dataSource.query('SELECT 1');
      const elapsedMs = Date.now() - startedAt;
      return {
        status: 'ok',
        database: 'up',
        elapsedMs,
        // A cold Neon compute typically answers in a few hundred ms; a warm
        // one in single-digit ms. Neither is a problem, but the distinction
        // is worth seeing when diagnosing a slow Sunday morning.
        note: elapsedMs > 200 ? 'database was probably asleep' : undefined,
      };
    } catch (error) {
      return {
        status: 'degraded',
        database: 'down',
        elapsedMs: Date.now() - startedAt,
        error: describeError(error),
      };
    }
  }
}

/**
 * A refused TCP connection surfaces as an AggregateError whose own `message`
 * is an empty string — useless in a log at 8am on a Sunday. Dig out the name,
 * the code and the nested causes instead.
 */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);

  const parts = [error.name];
  if (error.message) parts.push(error.message);

  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string') parts.push(`code=${code}`);

  const nested = (error as { errors?: unknown }).errors;
  if (Array.isArray(nested) && nested.length > 0) {
    const causes = nested
      .map((e) => (e instanceof Error ? (e as { code?: string }).code ?? e.message : String(e)))
      .filter(Boolean);
    if (causes.length > 0) parts.push(`causes=[${[...new Set(causes)].join(', ')}]`);
  }

  return parts.join(' ');
}
