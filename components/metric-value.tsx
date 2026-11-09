import { formatMetric, type MetricField } from "@/lib/metrics";

export function MetricValue({
  value,
  field,
}: {
  value: number | null | undefined;
  field?: MetricField;
}) {
  if (value === null || value === undefined) {
    return <span className="text-muted-foreground">未提供</span>;
  }
  return <span>{formatMetric(value, field)}</span>;
}
