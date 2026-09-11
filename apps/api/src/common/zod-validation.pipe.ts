import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common';
import type { ZodSchema } from 'zod';

/**
 * Validates a request body against a Zod schema from @benhai/shared.
 *
 * The same schema validates the form on the frontend, so a field that
 * changes shape breaks the build on both sides at once. That is the whole
 * point of keeping the schemas in the shared package.
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodSchema) {}

  transform(value: unknown, metadata: ArgumentMetadata) {
    /**
     * ONLY the body. A method-level @UsePipes() applies to EVERY argument,
     * including custom param decorators — so a handler written as
     * `(@CurrentUser() user, @Body() dto)` would hand the JWT payload to this
     * schema first and reject the request with "classGroupId Required",
     * naming a field the caller did in fact send. That failure points at the
     * wrong thing entirely, so the pipe refuses to judge arguments that were
     * never meant for it.
     *
     * Prefer `@Body(new ZodValidationPipe(schema))` at the parameter anyway;
     * this guard is here so the method-level form cannot go wrong quietly.
     */
    if (metadata.type !== 'body') return value;

    return parseOrThrow(this.schema, value);
  }
}

/**
 * The same thing for the QUERY STRING.
 *
 * A separate class rather than a flag, for the reason spelled out above: the
 * body pipe REFUSES anything that is not a body, and weakening that check to
 * take a parameter would reopen the failure it exists to prevent. Query
 * schemas also need z.coerce — everything arrives as a string — so the two
 * are never interchangeable in practice either.
 */
@Injectable()
export class ZodQueryPipe implements PipeTransform {
  constructor(private readonly schema: ZodSchema) {}

  transform(value: unknown, metadata: ArgumentMetadata) {
    if (metadata.type !== 'query') return value;
    return parseOrThrow(this.schema, value);
  }
}

function parseOrThrow(schema: ZodSchema, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new BadRequestException({
      message: 'Dữ liệu không hợp lệ',
      issues: result.error.issues.map((i) => ({
        field: i.path.join('.'),
        message: i.message,
      })),
    });
  }
  return result.data;
}
