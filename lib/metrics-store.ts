import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { metricIdempotencyKey, type Availability, type MetricMap } from "@/lib/metrics";

type Writer = Prisma.TransactionClient | typeof prisma;

export async function appendMetricSnapshot(
  db: Writer,
  input: {
    publicationId: string;
    metricAsOf: Date;
    metricSource: string;
    metrics: MetricMap;
    rawValues: Record<string, string>;
    availability: Availability;
    userId: string | null;
    sourceType: string;
  },
): Promise<"inserted" | "duplicate"> {
  const idempotencyKey = metricIdempotencyKey(
    input.publicationId,
    input.metricSource,
    input.metricAsOf,
    input.metrics,
  );
  // ON CONFLICT DO NOTHING keeps the surrounding import transaction usable.
  const written = await db.publicationMetric.createMany({
    data: [
      {
        publicationId: input.publicationId,
        metricAsOf: input.metricAsOf,
        capturedAt: new Date(),
        metricSource: input.metricSource,
        metrics: input.metrics as Prisma.InputJsonValue,
        rawValues: input.rawValues as Prisma.InputJsonValue,
        availability: input.availability as Prisma.InputJsonValue,
        idempotencyKey,
        createdBy: input.userId,
        sourceType: input.sourceType,
      },
    ],
    skipDuplicates: true,
  });
  return written.count === 1 ? "inserted" : "duplicate";
}
